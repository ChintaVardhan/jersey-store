import { createHmac, timingSafeEqual } from "crypto";
import type { Order } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { restockItems } from "@/lib/commerce";
import { sendOrderConfirmation } from "@/lib/email";
import { appUrl } from "@/lib/env";

export async function stripeClient() {
  const Stripe = (await import("stripe")).default;
  return new Stripe(process.env.STRIPE_SECRET_KEY!);
}

async function razorpayClient() {
  const Razorpay = (await import("razorpay")).default;
  return new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID!, key_secret: process.env.RAZORPAY_KEY_SECRET! });
}

export function validHmac(payload: string, signature: string, secret: string) {
  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("hex"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export async function startStripePayment(order: Order, email?: string | null) {
  const stripe = await stripeClient();
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: email || undefined,
    client_reference_id: order.id,
    metadata: { orderId: order.id },
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "inr",
          unit_amount: order.totalInr * 100,
          product_data: { name: `Jersey Store order ${order.orderNumber}` },
        },
      },
    ],
    success_url: `${appUrl()}/api/payments/stripe/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl()}/checkout?cancelled=${order.id}`,
  });
  await prisma.order.update({ where: { id: order.id }, data: { gatewayOrderId: session.id } });
  return session.url;
}

export async function startRazorpayPayment(order: Order) {
  const rzp = await razorpayClient();
  const created = await rzp.orders.create({
    amount: order.totalInr * 100,
    currency: "INR",
    receipt: order.orderNumber || order.id,
    notes: { orderId: order.id },
  });
  await prisma.order.update({ where: { id: order.id }, data: { gatewayOrderId: created.id } });
  return created.id;
}

/** Sends the money back through the gateway that took it. Throws if the gateway refuses. */
export async function refundOrder(order: Order) {
  if (order.refundedAt || !order.paymentId || order.paymentProvider === "DEMO") return;
  try {
    if (order.paymentProvider === "STRIPE") {
      const stripe = await stripeClient();
      await stripe.refunds.create({ payment_intent: order.paymentId }, { idempotencyKey: `refund_${order.id}` });
    } else {
      const rzp = await razorpayClient();
      await rzp.payments.refund(order.paymentId, { amount: order.totalInr * 100 });
    }
  } catch (err) {
    console.error(`Refund failed for order ${order.id}`, err);
    throw new Error("The payment provider did not accept the refund. Nothing was changed.");
  }
  await prisma.order.update({ where: { id: order.id }, data: { refundedAt: new Date() } });
}

/** Marks an order paid exactly once. A payment for an already cancelled order is refunded. */
export async function markPaid(orderId: string, paymentId: string) {
  const { count } = await prisma.order.updateMany({
    where: { id: orderId, status: "PENDING" },
    data: { status: "PAID", paymentId },
  });
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, user: { select: { email: true } } },
  });
  if (!order) return null;
  if (count === 1) {
    await sendOrderConfirmation(order);
  } else if (order.status === "CANCELLED" && !order.refundedAt && (!order.paymentId || order.paymentId === paymentId)) {
    const late = await prisma.order.update({ where: { id: orderId }, data: { paymentId } });
    await refundOrder(late);
  }
  return order;
}

/** Cancels an unpaid order, returning its stock and coupon use. Safe to call twice. */
export async function releaseOrder(orderId: string) {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    if (count !== 1) return;
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    await restockItems(tx, order.items);
    if (order.couponCode) {
      await tx.coupon.updateMany({
        where: { code: order.couponCode, timesUsed: { gt: 0 } },
        data: { timesUsed: { decrement: 1 } },
      });
    }
  });
}

/** Asks the gateway whether money arrived. Returns the payment id, or null when unpaid. */
async function findPayment(order: Order, closeIfUnpaid: boolean) {
  if (!order.gatewayOrderId) return null;
  if (order.paymentProvider === "STRIPE") {
    const stripe = await stripeClient();
    let session = await stripe.checkout.sessions.retrieve(order.gatewayOrderId);
    if (closeIfUnpaid && session.status === "open") {
      try {
        session = await stripe.checkout.sessions.expire(session.id);
      } catch {
        // It was paid or expired in the meantime; read the final state.
        session = await stripe.checkout.sessions.retrieve(session.id);
      }
    }
    if (session.payment_status !== "paid") return null;
    return typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id || null;
  }
  if (order.paymentProvider === "RAZORPAY") {
    const rzp = await razorpayClient();
    const { items } = await rzp.orders.fetchPayments(order.gatewayOrderId);
    const payment = items.find((p) => p.status === "captured") || items.find((p) => p.status === "authorized");
    if (!payment) return null;
    return (await captureRazorpayPayment(payment.id, order.gatewayOrderId, order.totalInr)) ? payment.id : null;
  }
  return null;
}

/**
 * Brings a PENDING order in line with its gateway: paid if the money arrived,
 * otherwise cancelled when `abandon` is set. Returns the final status.
 */
export async function reconcileOrder(order: Order, abandon: boolean) {
  if (order.status !== "PENDING") return order.status;
  const paymentId = await findPayment(order, abandon);
  if (paymentId) await markPaid(order.id, paymentId);
  else if (abandon) await releaseOrder(order.id);
  const fresh = await prisma.order.findUnique({ where: { id: order.id }, select: { status: true } });
  return fresh?.status || order.status;
}

/** Frees stock held by payments nobody finished, for stores without webhooks. */
export async function releaseStaleOrders() {
  const stale = await prisma.order.findMany({
    where: {
      status: "PENDING",
      paymentProvider: { not: "DEMO" },
      createdAt: { lt: new Date(Date.now() - 60 * 60 * 1000) },
    },
    take: 5,
    orderBy: { createdAt: "asc" },
  });
  for (const order of stale) {
    await reconcileOrder(order, true).catch((err) => console.error(`Could not reconcile order ${order.id}`, err));
  }
}

export async function captureRazorpayPayment(paymentId: string, gatewayOrderId: string, totalInr: number) {
  const rzp = await razorpayClient();
  let payment = await rzp.payments.fetch(paymentId);
  if (payment.order_id !== gatewayOrderId || Number(payment.amount) !== totalInr * 100) return false;
  // Accounts without auto-capture leave payments authorized, and those expire unpaid.
  if (payment.status === "authorized") payment = await rzp.payments.capture(paymentId, totalInr * 100, "INR");
  return payment.status === "captured";
}
