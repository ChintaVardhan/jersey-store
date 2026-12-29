import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageCatalog } from "@/lib/roles";

const schema = z.object({ id: z.string(), handled: z.boolean() });

export async function PATCH(req: Request) {
  const session = await auth();
  if (!canManageCatalog(session?.user?.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const { count } = await prisma.contactMessage.updateMany({
    where: { id: parsed.data.id },
    data: { handled: parsed.data.handled },
  });
  if (!count) return NextResponse.json({ error: "Message not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
