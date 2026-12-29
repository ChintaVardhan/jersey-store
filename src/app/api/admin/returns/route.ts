import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageCatalog } from "@/lib/roles";
import { restockItems } from "@/lib/commerce";
import { refundOrder } from "@/lib/payments";

const schema = z.object({
  id: z.string(),
  action: z.enum(["REFUND", "REPLACEMENT"]),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!canManageCatalog(session?.user?.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  try {
    const existing = await prisma.order.findUnique({
      where: { id: parsed.data.id },
      include: { items: true },
    });
    if (!existing) throw new Error("Order not found");
    if (existing.status !== "RETURN_REQUESTED" && existing.status !== "RETURNED") {
      throw new Error("This order has no open return.");
    }
    const refund = parsed.data.action === "REFUND";
    if (refund) await refundOrder(existing);

    const order = await prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: existing.id, status: existing.status },
        data: { status: refund ? "CANCELLED" : "PROCESSING" },
      });
      if (count && refund) await restockItems(tx, existing.items);
      return tx.order.findUnique({ where: { id: existing.id } });
    });
    return NextResponse.json({ order });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Update failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
