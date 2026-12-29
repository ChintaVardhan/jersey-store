import type { Order, OrderItem } from "@prisma/client";
import { appUrl } from "@/lib/env";
import { formatInr } from "@/lib/utils";

export function hasEmail() {
  return Boolean(process.env.RESEND_API_KEY);
}

/** Returns true only when the provider accepted the message. Never throws. */
export async function sendEmail(message: { to: string; subject: string; text: string; replyTo?: string }) {
  if (!hasEmail()) return false;
  try {
    const { Resend } = await import("resend");
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: process.env.EMAIL_FROM || "Jersey Store <onboarding@resend.dev>",
      ...message,
    });
    if (error) console.error("Email rejected:", error.message);
    return !error;
  } catch (err) {
    console.error("Email failed", err);
    return false;
  }
}

type OrderWithDetails = Order & { items: OrderItem[]; user: { email: string } };

function describeItems(items: OrderItem[]) {
  return items
    .map((i) => {
      const print = [i.customName, i.customNumber && `#${i.customNumber}`, i.patches].filter(Boolean).join(" ");
      return `- ${i.productName}, size ${i.size} × ${i.quantity}${print ? ` (${print})` : ""}: ${formatInr(i.unitPriceInr * i.quantity)}`;
    })
    .join("\n");
}

export function sendOrderConfirmation(order: OrderWithDetails) {
  return sendEmail({
    to: order.user.email,
    subject: `Order ${order.orderNumber} confirmed`,
    text: [
      `Thanks for your order ${order.orderNumber}.`,
      describeItems(order.items),
      `Shipping: ${order.shippingInr ? formatInr(order.shippingInr) : "Free"}\nTotal paid: ${formatInr(order.totalInr)}`,
      `Track it: ${appUrl()}/track?q=${order.orderNumber}`,
    ].join("\n\n"),
  });
}

export function sendOrderShipped(order: OrderWithDetails) {
  return sendEmail({
    to: order.user.email,
    subject: `Order ${order.orderNumber} has shipped`,
    text: [
      `Your order ${order.orderNumber} is on its way.`,
      describeItems(order.items),
      `Tracking number: ${order.trackingNumber || order.waybill}`,
      `Track it: ${appUrl()}/track?q=${order.orderNumber}`,
    ].join("\n\n"),
  });
}
