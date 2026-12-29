import { NextResponse } from "next/server";
import { captureRazorpayPayment, markPaid, validHmac } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const body = await req.text();
  if (!secret || !validHmac(body, req.headers.get("x-razorpay-signature") || "", secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const event = JSON.parse(body);
  if (event.event === "payment.captured" || event.event === "payment.authorized") {
    const payment = event.payload?.payment?.entity;
    const order = payment?.order_id
      ? await prisma.order.findFirst({ where: { gatewayOrderId: payment.order_id } })
      : null;
    // A thrown error answers 500, so Razorpay retries.
    if (order && (await captureRazorpayPayment(payment.id, payment.order_id, order.totalInr))) {
      await markPaid(order.id, payment.id);
    }
  }
  return NextResponse.json({ ok: true });
}
