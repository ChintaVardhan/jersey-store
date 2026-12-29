/** Server-only settings, read at request time. */

/** Demo pay, on-screen reset codes and demo login hints. Never turn on for a live store. */
export function isDemoMode() {
  return process.env.DEMO_MODE === "true";
}

export function hasRazorpay() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export function hasStripe() {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function hasGoogle() {
  return Boolean(process.env.AUTH_GOOGLE_CLIENT_ID && process.env.AUTH_GOOGLE_CLIENT_SECRET);
}

/** Demo pay marks orders paid for free, so it disappears once a real gateway is set up. */
export function hasDemoPay() {
  return isDemoMode() && !hasRazorpay() && !hasStripe();
}

export function appUrl() {
  return (process.env.AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
}
