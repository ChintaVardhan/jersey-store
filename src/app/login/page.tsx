"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";
import { safePath, useStoreConfig } from "@/lib/store-config";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function LoginForm() {
  const params = useSearchParams();
  const callbackUrl = safePath(params.get("callbackUrl"));
  const config = useStoreConfig();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const fd = new FormData(e.currentTarget);
    const res = await signIn("credentials", {
      email: String(fd.get("email")),
      password: String(fd.get("password")),
      redirect: false,
    });
    if (res?.error) {
      setError("Invalid email or password");
      setLoading(false);
      return;
    }
    window.location.assign(callbackUrl);
  }

  return (
    <div className="mx-auto max-w-md px-3 pb-24 pt-[max(5.5rem,calc(env(safe-area-inset-top)+4.5rem))] sm:px-4 sm:pb-20 sm:pt-28">
      <h1 className="font-display text-4xl tracking-tight">Login</h1>
      {config?.demoMode ? (
        <p className="mt-2 text-sm text-neutral-600">Demo: fan@jerseystore.com / jersey123</p>
      ) : null}
      <form onSubmit={onSubmit} className="mt-8 space-y-3">
        <input
          name="email"
          type="email"
          required
          placeholder="Email"
          className="w-full border border-neutral-300 px-3 py-2 outline-none focus:border-black"
        />
        <input
          name="password"
          type="password"
          required
          placeholder="Password"
          className="w-full border border-neutral-300 px-3 py-2 outline-none focus:border-black"
        />
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="w-full bg-black py-3 text-[11px] uppercase tracking-[0.2em] text-lime"
        >
          {loading ? "…" : "Enter"}
        </button>
      </form>
      {config?.google ? (
        <button
          type="button"
          onClick={() => signIn("google", { callbackUrl })}
          className="mt-3 w-full border border-neutral-300 py-3 text-[11px] uppercase tracking-[0.2em]"
        >
          Continue with Google
        </button>
      ) : null}
      <p className="mt-6 text-sm text-neutral-600">
        New here?{" "}
        <Link href={`/signup?callbackUrl=${encodeURIComponent(callbackUrl)}`} className="underline">
          Sign up
        </Link>{" "}
        ·{" "}
        <Link href="/forgot-password" className="underline">
          Forgot password
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
