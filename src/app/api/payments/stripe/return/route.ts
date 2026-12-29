import { NextResponse } from "next/server";
import { appUrl, hasStripe } from "@/lib/env";
import { reconcileOrder } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

/** Stripe sends the shopper here after paying. The session is checked with Stripe, not trusted. */
export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session_id");
  const order =
    sessionId && hasStripe() ? await prisma.order.findFirst({ where: { gatewayOrderId: sessionId } }) : null;
  if (!order) return NextResponse.redirect(`${appUrl()}/account/orders`);

  const status = await reconcileOrder(order, false).catch((err) => {
    console.error("Stripe confirmation failed", err);
    return order.status;
  });
  const query = status === "PENDING" || status === "CANCELLED" ? "pending" : "success";
  return NextResponse.redirect(`${appUrl()}/account/orders?${query}=${encodeURIComponent(order.orderNumber || order.id)}`);
}
