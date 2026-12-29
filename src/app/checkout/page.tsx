"use client";

import { FormEvent, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { customLabel, itemKey, useCartCheck, useCartStore } from "@/store/cart-store";
import { useStoreConfig, type PaymentMethod } from "@/lib/store-config";
import { formatInr, FREE_SHIPPING_INR, SHIPPING_FEE_INR } from "@/lib/utils";

const FIELDS = [
  ["fullName", "Full name", "name"],
  ["phone", "Phone", "tel"],
  ["line1", "Address line 1", "address-line1"],
  ["line2", "Address line 2 (optional)", "address-line2"],
  ["city", "City", "address-level2"],
  ["state", "State", "address-level1"],
  ["postalCode", "PIN / ZIP", "postal-code"],
  ["country", "Country", "country"],
] as const;

type Address = Record<(typeof FIELDS)[number][0], string | null> & { id: string };

const METHOD_LABELS: Record<PaymentMethod, string> = {
  RAZORPAY: "UPI, cards, netbanking (Razorpay)",
  STRIPE: "Card (Stripe)",
  DEMO: "Demo pay",
};

type RazorpayOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string; email: string; contact: string };
  handler: (response: Record<string, string>) => void;
  modal: { ondismiss: () => void };
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("Could not load Razorpay. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
}

export default function CheckoutPage() {
  const { data: session, status } = useSession();
  const config = useStoreConfig();
  const items = useCartStore((s) => s.items);
  const clear = useCartStore((s) => s.clear);
  const problems = useCartCheck();
  const total = items.reduce((sum, i) => sum + i.priceInr * i.quantity, 0);
  const shipping = total === 0 || total >= FREE_SHIPPING_INR ? 0 : SHIPPING_FEE_INR;
  const shippingGap = Math.max(0, FREE_SHIPPING_INR - total);
  const [chosen, setProvider] = useState<PaymentMethod | null>(null);
  const [addresses, setAddresses] = useState<Address[] | null>(null);
  const [addressId, setAddressId] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [discount, setDiscount] = useState(0);
  const [couponNote, setCouponNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const payable = Math.max(0, total - discount) + shipping;
  const methods = config?.payments || [];
  const provider = chosen || methods[0];
  const address = addresses?.find((a) => a.id === addressId);
  const signedIn = Boolean(session);

  useEffect(() => {
    if (!signedIn) return;
    fetch("/api/addresses")
      .then((res) => res.json())
      .then((data) => {
        setAddresses(data.addresses || []);
        setAddressId(data.addresses?.[0]?.id || "");
      })
      .catch(() => setAddresses([]));
  }, [signedIn]);

  // Coming back from Stripe without paying: free the reserved stock.
  useEffect(() => {
    const orderId = new URLSearchParams(window.location.search).get("cancelled");
    if (!orderId || !signedIn) return;
    window.history.replaceState(null, "", "/checkout");
    closePayment(orderId).then((paid) => {
      if (!paid) setError("Payment cancelled. You have not been charged, and your bag is still here.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  function finish(reference: string) {
    setLeaving(true);
    clear();
    window.location.assign(`/account/orders?success=${encodeURIComponent(reference)}`);
  }

  /** Ends an unfinished payment. Returns true when it turned out to be paid after all. */
  async function closePayment(orderId: string) {
    const res = await fetch(`/api/orders/${orderId}/payment`, { method: "DELETE" }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!data?.status || data.status === "CANCELLED" || data.status === "PENDING") return false;
    finish(data.orderNumber || orderId);
    return true;
  }

  async function payWithRazorpay(
    data: { orderId: string; orderNumber: string; totalInr: number; razorpayOrderId: string; razorpayKey: string },
    contact: { name: string; phone: string }
  ) {
    try {
      await loadRazorpay();
    } catch (err) {
      await closePayment(data.orderId);
      throw err;
    }
    new window.Razorpay!({
      key: data.razorpayKey,
      order_id: data.razorpayOrderId,
      amount: data.totalInr * 100,
      currency: "INR",
      name: "Jersey Store",
      description: `Order ${data.orderNumber}`,
      prefill: { name: contact.name, email: session?.user?.email || "", contact: contact.phone },
      handler: async (response) => {
        const res = await fetch("/api/payments/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(response),
        }).catch(() => null);
        if (res?.ok) return finish(data.orderNumber);
        const body = await res?.json().catch(() => null);
        setError(body?.error || "We could not confirm your payment yet. Check your orders before paying again.");
        setLoading(false);
      },
      modal: {
        ondismiss: async () => {
          if (await closePayment(data.orderId)) return;
          setError("Payment cancelled. You have not been charged, and your bag is still here.");
          setLoading(false);
        },
      },
    }).open();
  }

  async function applyCoupon() {
    setCouponNote("");
    const code = couponCode.trim();
    if (!code) {
      setDiscount(0);
      return;
    }
    const res = await fetch(`/api/coupons/validate?code=${encodeURIComponent(code)}&subtotal=${total}`);
    const data = await res.json().catch(() => ({}));
    if (!data.valid) {
      setDiscount(0);
      setCouponNote(data.message || "Invalid code");
      return;
    }
    setCouponCode(data.code || code.toUpperCase());
    setDiscount(data.discountInr || 0);
    setCouponNote(data.message || "Applied");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const fd = new FormData(e.currentTarget);

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((i) => ({
            productId: i.productId,
            size: i.size,
            quantity: i.quantity,
            customName: i.customName,
            customNumber: i.customNumber,
            patches: i.patches,
          })),
          fullName: fd.get("fullName"),
          phone: fd.get("phone"),
          line1: fd.get("line1"),
          line2: fd.get("line2"),
          city: fd.get("city"),
          state: fd.get("state"),
          postalCode: fd.get("postalCode"),
          country: fd.get("country") || "IN",
          provider,
          couponCode: discount > 0 ? couponCode : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Checkout failed");

      if (data.url) {
        // The bag is kept until Stripe confirms, in case the shopper turns back.
        window.location.assign(data.url);
        return;
      }
      if (data.razorpayOrderId) {
        await payWithRazorpay(data, { name: String(fd.get("fullName")), phone: String(fd.get("phone")) });
        return;
      }
      finish(data.orderNumber || data.orderId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
      setLoading(false);
    }
  }

  if (status === "loading" || leaving || (signedIn && !addresses)) {
    return <div className="px-4 pt-28 text-center text-neutral-500">Loading…</div>;
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-lg px-4 pb-20 pt-28 text-center">
        <h1 className="font-display text-3xl">Login to checkout</h1>
        <p className="mt-2 text-neutral-600">
          Create a free account or login — your bag stays ready.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login?callbackUrl=/checkout" className="bg-black px-5 py-3 text-[11px] uppercase tracking-widest text-lime">
            Login
          </Link>
          <Link
            href="/signup?callbackUrl=/checkout"
            className="border border-black px-5 py-3 text-[11px] uppercase tracking-widest"
          >
            Sign up
          </Link>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg px-4 pb-20 pt-28 text-center">
        <h1 className="font-display text-3xl">Nothing to checkout</h1>
        <Link href="/shop" className="mt-6 inline-block underline">
          Back to shop
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-3 pb-24 pt-[max(5.5rem,calc(env(safe-area-inset-top)+4.5rem))] lg:grid-cols-2 sm:gap-10 sm:px-8 sm:pb-20 sm:pt-24">
      <div>
        <h1 className="font-display text-[2.35rem] tracking-tight sm:text-4xl">Checkout</h1>
        <form onSubmit={onSubmit} className="mt-6 space-y-3 sm:mt-8">
          {addresses?.length ? (
            <select
              aria-label="Saved address"
              value={addressId}
              onChange={(e) => setAddressId(e.target.value)}
              className="min-h-11 w-full border border-neutral-300 px-3 py-2.5 outline-none focus:border-black"
            >
              {addresses.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.fullName}, {a.line1}, {a.city}
                </option>
              ))}
              <option value="">Use a new address</option>
            </select>
          ) : null}
          {FIELDS.map(([name, label, autoComplete]) => (
            <input
              key={`${addressId}-${name}`}
              name={name}
              aria-label={label}
              autoComplete={autoComplete}
              type={name === "phone" ? "tel" : "text"}
              required={name !== "line2"}
              defaultValue={address?.[name] || (name === "country" ? "IN" : "")}
              placeholder={label}
              className="min-h-11 w-full border border-neutral-300 px-3 py-2.5 outline-none focus:border-black"
            />
          ))}

          <div className="flex gap-2 pt-2">
            <input
              value={couponCode}
              onChange={(e) => {
                setCouponCode(e.target.value.toUpperCase());
                setDiscount(0);
                setCouponNote("");
              }}
              aria-label="Coupon code"
              placeholder="Coupon code"
              className="w-full border border-neutral-300 px-3 py-2 outline-none focus:border-black"
            />
            <button type="button" onClick={applyCoupon} className="border border-black px-3 text-[10px] uppercase tracking-[0.14em]">
              Apply
            </button>
          </div>
          {couponNote ? <p className="text-xs text-neutral-600">{couponNote}</p> : null}

          <div className="pt-4">
            <p className="text-[10px] uppercase tracking-[0.2em] text-neutral-500">Payment</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {methods.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={provider === p}
                  onClick={() => setProvider(p)}
                  className={`border px-3 py-2 text-xs ${provider === p ? "border-black bg-lime" : "border-neutral-300"}`}
                >
                  {METHOD_LABELS[p]}
                </button>
              ))}
            </div>
            {config && !methods.length ? (
              <p className="mt-2 text-sm text-red-600">Online payment is not available right now. Please try again later.</p>
            ) : null}
            {provider === "DEMO" ? (
              <p className="mt-2 text-xs text-neutral-500">Test order. No money is taken.</p>
            ) : null}
          </div>

          {problems.size ? (
            <p className="text-sm text-red-600">
              Some kits in your bag are unavailable.{" "}
              <Link href="/cart" className="underline">
                Update your bag
              </Link>
            </p>
          ) : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}

          <button
            type="submit"
            disabled={loading || !provider || problems.size > 0}
            className="mt-4 w-full bg-black py-3 text-[11px] uppercase tracking-[0.22em] text-lime disabled:opacity-60"
          >
            {loading ? "Processing…" : `Pay ${formatInr(payable)}`}
          </button>
        </form>
      </div>

      <aside className="panel h-fit p-6">
        <h2 className="font-display text-xl">Order</h2>
        <ul className="mt-4 space-y-3 text-sm">
          {items.map((i) => (
            <li key={itemKey(i)} className="flex justify-between gap-4">
              <span>
                {i.name} × {i.quantity}
                <span className="block text-neutral-500">
                  Size {i.size}
                  {customLabel(i) ? ` · ${customLabel(i)}` : ""}
                </span>
              </span>
              <span>{formatInr(i.priceInr * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-4 space-y-1 border-t pt-4 text-sm">
          <p className="pb-2 text-neutral-600">
            {shippingGap === 0 ? "Free shipping on this bag." : `Add ${formatInr(shippingGap)} more for free shipping`}
          </p>
          {discount > 0 ? (
            <div className="flex justify-between">
              <span>Discount {couponCode}</span>
              <span>−{formatInr(discount)}</span>
            </div>
          ) : null}
          <div className="flex justify-between">
            <span>Shipping</span>
            <span>{shipping === 0 ? "Free" : formatInr(shipping)}</span>
          </div>
          <div className="flex justify-between font-semibold">
            <span>Total</span>
            <span>{formatInr(payable)}</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
