import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { hasStripe } from "@/lib/env";
import { markPaid, releaseOrder, stripeClient } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !hasStripe()) return NextResponse.json({ error: "Not set up" }, { status: 400 });

  const stripe = await stripeClient();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") || "", secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const session = event.data.object;
      const order = await prisma.order.findFirst({ where: { gatewayOrderId: session.id } });
      if (!order) break;
      const intent = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
      if (session.payment_status === "paid" && intent) await markPaid(order.id, intent);
      else if (event.type !== "checkout.session.completed") await releaseOrder(order.id);
    }
  }
  return NextResponse.json({ ok: true });
}
