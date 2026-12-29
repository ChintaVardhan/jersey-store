import { NextResponse } from "next/server";
import { randomInt } from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { hasEmail, sendEmail } from "@/lib/email";
import { isDemoMode } from "@/lib/env";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  email: z.string().trim().email(),
});

const RESEND_WAIT_MS = 60 * 1000;

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email" }, { status: 400 });
  }

  const demo = isDemoMode() && !hasEmail();
  if (!hasEmail() && !demo) {
    return NextResponse.json(
      { error: "Password reset by email is not available right now. Please use the contact page and we will help." },
      { status: 503 }
    );
  }

  // The same answer for every address, so nobody can find out who has an account.
  const answer = { ok: true, message: "If this email is registered, a 6-digit code is on its way. It expires in 15 minutes." };

  const email = parsed.data.email.toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.isActive === false) return NextResponse.json(answer);

  const existing = await prisma.passwordReset.findUnique({ where: { email } });
  if (!demo && existing && Date.now() - existing.createdAt.getTime() < RESEND_WAIT_MS) {
    return NextResponse.json(answer);
  }

  const code = String(randomInt(100000, 1000000));
  const data = {
    codeHash: await bcrypt.hash(code, 10),
    attempts: 0,
    expires: new Date(Date.now() + 15 * 60 * 1000),
    createdAt: new Date(),
  };
  await prisma.passwordReset.upsert({ where: { email }, update: data, create: { email, ...data } });

  if (demo) {
    return NextResponse.json({ ok: true, message: "Demo mode: use the code below. It expires in 15 minutes.", demoOtp: code });
  }

  // Not awaited: waiting would make registered addresses answer noticeably slower.
  void sendEmail({
    to: email,
    subject: "Jersey Store password reset",
    text: `Your Jersey Store reset code is ${code}. It expires in 15 minutes.\n\nIf you did not ask for this, ignore this email.`,
  });
  return NextResponse.json(answer);
}
