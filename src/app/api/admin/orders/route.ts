import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageCatalog } from "@/lib/roles";
import { ORDER_STATUSES, restockItems } from "@/lib/commerce";
import { sendOrderShipped } from "@/lib/email";
import { refundOrder } from "@/lib/payments";

const schema = z.object({
  id: z.string(),
  status: z.enum(ORDER_STATUSES),
  trackingNumber: z.string().optional().nullable(),
});

export async function PATCH(req: Request) {
  const session = await auth();
  if (!canManageCatalog(session?.user?.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const { id, status, trackingNumber } = parsed.data;

  try {
    const existing = await prisma.order.findUnique({ where: { id }, include: { items: true } });
    if (!existing) throw new Error("Order not found");

    const cancelling = status === "CANCELLED" && existing.status !== "CANCELLED";
    const reopening = status !== "CANCELLED" && existing.status === "CANCELLED";
    if (reopening && existing.refundedAt) throw new Error("This order was refunded, so it cannot be reopened.");
    if (cancelling) await refundOrder(existing);

    const order = await prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: existing.status },
        data: {
          status,
          ...(trackingNumber !== undefined ? { trackingNumber: trackingNumber?.trim() || null } : {}),
        },
      });
      if (!count) throw new Error("This order just changed. Reload and try again.");

      if (cancelling) await restockItems(tx, existing.items);
      if (reopening) {
        for (const item of existing.items) {
          const taken = await tx.product.updateMany({
            where: { id: item.productId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (!taken.count) throw new Error(`Not enough stock to reopen: ${item.productName}`);
        }
      }
      return tx.order.findUniqueOrThrow({
        where: { id },
        include: { items: true, user: { select: { email: true } } },
      });
    });

    if (status === "SHIPPED" && existing.status !== "SHIPPED") await sendOrderShipped(order);
    return NextResponse.json({ order: { id: order.id, status: order.status, trackingNumber: order.trackingNumber } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Update failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
