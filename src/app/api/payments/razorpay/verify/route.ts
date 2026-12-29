import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { hasRazorpay } from "@/lib/env";
import { captureRazorpayPayment, markPaid, validHmac } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!hasRazorpay()) return NextResponse.json({ error: "Razorpay is not set up" }, { status: 400 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payment response" }, { status: 400 });

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;
  if (!validHmac(`${razorpay_order_id}|${razorpay_payment_id}`, razorpay_signature, process.env.RAZORPAY_KEY_SECRET!)) {
    return NextResponse.json({ error: "Payment could not be verified" }, { status: 400 });
  }

  const order = await prisma.order.findFirst({ where: { gatewayOrderId: razorpay_order_id } });
  if (!order || order.userId !== session.user.id) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  try {
    if (!(await captureRazorpayPayment(razorpay_payment_id, razorpay_order_id, order.totalInr))) {
      return NextResponse.json({ error: "Payment has not completed yet" }, { status: 400 });
    }
    const paid = await markPaid(order.id, razorpay_payment_id);
    if (paid?.status === "CANCELLED") {
      return NextResponse.json({ error: "This order was already cancelled, so the payment is being refunded." }, { status: 409 });
    }
    return NextResponse.json({ orderNumber: order.orderNumber });
  } catch (err) {
    console.error("Razorpay verification failed", err);
    return NextResponse.json({ error: "Could not confirm the payment yet. Check your orders in a minute." }, { status: 502 });
  }
}
