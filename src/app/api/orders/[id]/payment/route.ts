import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { reconcileOrder } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

/** Gives up on an unfinished payment. If the money did arrive, the order is confirmed instead. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Login required" }, { status: 401 });

  const { id } = await ctx.params;
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order || order.userId !== session.user.id) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  try {
    const status = await reconcileOrder(order, true);
    return NextResponse.json({ status, orderNumber: order.orderNumber });
  } catch (err) {
    console.error("Could not check payment", err);
    return NextResponse.json({ error: "Could not check this payment. Try again in a minute." }, { status: 502 });
  }
}
