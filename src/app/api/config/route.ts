import { NextResponse } from "next/server";
import { hasDemoPay, hasGoogle, hasRazorpay, hasStripe, isDemoMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    demoMode: isDemoMode(),
    google: hasGoogle(),
    payments: [hasRazorpay() && "RAZORPAY", hasStripe() && "STRIPE", hasDemoPay() && "DEMO"].filter(Boolean),
  });
}
