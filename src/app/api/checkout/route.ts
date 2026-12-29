import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseJsonArray, PATCH_FEE_INR } from "@/lib/utils";
import { deliveryEta, discountForCoupon, makeOrderNumber, makeWaybill, shippingForSubtotal } from "@/lib/commerce";
import { sendOrderConfirmation } from "@/lib/email";
import { hasDemoPay, hasRazorpay, hasStripe } from "@/lib/env";
import { releaseOrder, releaseStaleOrders, startRazorpayPayment, startStripePayment } from "@/lib/payments";

const itemSchema = z.object({
  productId: z.string(),
  size: z.string(),
  quantity: z.number().int().min(1).max(10),
  customName: z.string().max(12).optional(),
  customNumber: z.string().regex(/^\d{0,2}$/).optional(),
  patches: z.string().max(40).optional(),
});

const schema = z.object({
  items: z.array(itemSchema).min(1),
  fullName: z.string().min(2),
  phone: z.string().min(8),
  line1: z.string().min(3),
  line2: z.string().optional().nullable(),
  city: z.string().min(2),
  state: z.string().min(2),
  postalCode: z.string().min(4),
  country: z.string().default("IN"),
  provider: z.enum(["DEMO", "RAZORPAY", "STRIPE"]),
  couponCode: z.string().max(24).optional(),
});

/** A problem the shopper can act on; other errors stay in the server log. */
class CheckoutError extends Error {}

function patchSurcharge(patches?: string) {
  return patches && patches.trim() && patches !== "None" ? PATCH_FEE_INR : 0;
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Check your bag and delivery details, then try again." }, { status: 400 });
  }

  const data = parsed.data;
  const userId = session.user.id;
  const available = { DEMO: hasDemoPay(), RAZORPAY: hasRazorpay(), STRIPE: hasStripe() };
  if (!available[data.provider]) {
    return NextResponse.json({ error: "This payment method is not available." }, { status: 400 });
  }

  await releaseStaleOrders();

  let order;
  try {
    order = await prisma.$transaction(async (tx) => {
      const productIds = [...new Set(data.items.map((i) => i.productId))];
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
      });
      const map = new Map(products.map((p) => [p.id, p]));

      const qtyByProduct = new Map<string, number>();
      for (const item of data.items) {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
      }

      for (const [productId, qty] of qtyByProduct) {
        const product = map.get(productId);
        if (!product) throw new CheckoutError("A kit in your bag is no longer sold. Remove it and try again.");
        if (product.stock < qty) {
          throw new CheckoutError(`Not enough stock for ${product.name}`);
        }
      }

      let subtotal = 0;
      const orderItems = [];

      for (const item of data.items) {
        const product = map.get(item.productId)!;
        if (!parseJsonArray(product.sizes).includes(item.size)) {
          throw new CheckoutError(`${product.name} is not sold in size ${item.size}.`);
        }
        const unit = product.priceInr + patchSurcharge(item.patches);
        subtotal += unit * item.quantity;
        orderItems.push({
          productId: product.id,
          productName: product.name,
          size: item.size,
          quantity: item.quantity,
          unitPriceInr: unit,
          customName: item.customName || null,
          customNumber: item.customNumber || null,
          patches: item.patches || null,
        });
      }

      let discount = 0;
      let couponCode: string | null = null;
      let couponId: string | null = null;
      let couponLimit = 0;
      if (data.couponCode?.trim()) {
        const code = data.couponCode.trim().toUpperCase();
        const coupon = await tx.coupon.findUnique({ where: { code } });
        if (!coupon) throw new CheckoutError("Invalid coupon code");
        const applied = discountForCoupon(coupon, subtotal);
        if (!applied.ok) throw new CheckoutError(applied.message);
        discount = applied.discountInr;
        couponCode = coupon.code;
        couponId = coupon.id;
        couponLimit = coupon.usageLimit;
      }

      const shipping = shippingForSubtotal(subtotal);
      const total = Math.max(0, subtotal - discount) + shipping;

      const shipTo = {
        fullName: data.fullName,
        phone: data.phone,
        line1: data.line1,
        line2: data.line2 || null,
        city: data.city,
        state: data.state,
        postalCode: data.postalCode,
        country: data.country,
      };
      // Reuse a saved address when it matches, so repeat orders do not pile up copies.
      const address =
        (await tx.address.findFirst({ where: { userId, ...shipTo } })) ||
        (await tx.address.create({
          data: { userId, ...shipTo, isDefault: (await tx.address.count({ where: { userId } })) === 0 },
        }));

      for (const [productId, qty] of qtyByProduct) {
        const updated = await tx.product.updateMany({
          where: { id: productId, stock: { gte: qty } },
          data: { stock: { decrement: qty } },
        });
        if (updated.count !== 1) {
          const product = map.get(productId);
          throw new CheckoutError(`Not enough stock for ${product?.name || "item"}`);
        }
      }

      if (couponId) {
        const redeemed = await tx.coupon.updateMany({
          where: { id: couponId, active: true, timesUsed: { lt: couponLimit } },
          data: { timesUsed: { increment: 1 } },
        });
        if (redeemed.count !== 1) throw new CheckoutError("This code has reached its usage limit.");
      }

      await tx.user.update({
        where: { id: userId },
        data: { phone: data.phone },
      });

      let orderNumber = makeOrderNumber();
      let waybill = makeWaybill();
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const clash = await tx.order.findFirst({
          where: { OR: [{ orderNumber }, { waybill }] },
          select: { id: true },
        });
        if (!clash) break;
        orderNumber = makeOrderNumber();
        waybill = makeWaybill();
      }

      return tx.order.create({
        data: {
          userId,
          addressId: address.id,
          shippingAddress: JSON.stringify(shipTo),
          status: data.provider === "DEMO" ? "PAID" : "PENDING",
          orderNumber,
          waybill,
          paymentProvider: data.provider,
          paymentId: data.provider === "DEMO" ? `demo_${Date.now()}` : null,
          subtotalInr: subtotal,
          discountInr: discount,
          couponCode,
          shippingInr: shipping,
          totalInr: total,
          etaAt: deliveryEta(orderItems.some((i) => i.customName || i.customNumber || i.patches)),
          items: { create: orderItems },
        },
        include: { items: true, user: { select: { email: true } } },
      });
    });
  } catch (err) {
    if (!(err instanceof CheckoutError)) console.error("Checkout failed", err);
    const message = err instanceof CheckoutError ? err.message : "Checkout failed. Please try again.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const summary = { mode: data.provider, orderId: order.id, orderNumber: order.orderNumber, totalInr: order.totalInr };

  if (data.provider === "DEMO") {
    await sendOrderConfirmation(order);
    return NextResponse.json(summary);
  }

  // The gateway is called after the order is saved, so a slow gateway never holds the database.
  try {
    if (data.provider === "STRIPE") {
      return NextResponse.json({ ...summary, url: await startStripePayment(order, order.user.email) });
    }
    return NextResponse.json({
      ...summary,
      razorpayOrderId: await startRazorpayPayment(order),
      razorpayKey: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    console.error("Could not start payment", err);
    await releaseOrder(order.id);
    return NextResponse.json({ error: "The payment service did not respond. You have not been charged." }, { status: 502 });
  }
}
