import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  email: z.string().trim().email(),
  otp: z.string().trim().length(6),
  newPassword: z.string().min(6).max(72),
});

const MAX_ATTEMPTS = 5;

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter the 6-digit code and a new password of at least 6 characters." }, { status: 400 });
  }

  const email = parsed.data.email.toLowerCase();
  const invalid = () =>
    NextResponse.json({ error: "That code is wrong or has expired. Check it, or request a new one." }, { status: 400 });

  // Counting the attempt before checking the code keeps parallel guesses within the limit.
  const { count } = await prisma.passwordReset.updateMany({
    where: { email, attempts: { lt: MAX_ATTEMPTS }, expires: { gt: new Date() } },
    data: { attempts: { increment: 1 } },
  });
  if (!count) return invalid();

  const reset = await prisma.passwordReset.findUnique({ where: { email } });
  if (!reset || !(await bcrypt.compare(parsed.data.otp, reset.codeHash))) return invalid();

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return invalid();

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.passwordReset.deleteMany({ where: { email } }),
  ]);
  return NextResponse.json({ ok: true, message: "Password reset. You can log in with your new password." });
}
