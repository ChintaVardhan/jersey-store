import { NextResponse } from "next/server";
import { z } from "zod";
import { sendEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  message: z.string().trim().min(5).max(3000),
});

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter your name, a valid email and a message." }, { status: 400 });
  }
  const { name, email, message } = parsed.data;
  await prisma.contactMessage.create({ data: { name, email: email.toLowerCase(), message } });
  if (process.env.SUPPORT_EMAIL) {
    await sendEmail({
      to: process.env.SUPPORT_EMAIL,
      replyTo: email,
      subject: "New message from the store",
      text: `From ${name} (${email})\n\n${message}`,
    });
  }
  return NextResponse.json({ ok: true, message: "Message sent. We will reply by email." }, { status: 201 });
}
