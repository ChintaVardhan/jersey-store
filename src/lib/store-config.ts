"use client";

import { useEffect, useState } from "react";

export type PaymentMethod = "RAZORPAY" | "STRIPE" | "DEMO";

export type StoreConfig = {
  demoMode: boolean;
  google: boolean;
  payments: PaymentMethod[];
};

/** Which optional features this store has switched on. Null while loading. */
export function useStoreConfig() {
  const [config, setConfig] = useState<StoreConfig | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/config")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setConfig(data);
      })
      .catch(() => {
        if (!cancelled) setConfig({ demoMode: false, google: false, payments: [] });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return config;
}

/** Only follow same-site paths after login, never a full or javascript: URL. */
export function safePath(path: string | null, fallback = "/account") {
  if (!path || typeof window === "undefined") return fallback;
  try {
    const url = new URL(path, window.location.origin);
    return url.origin === window.location.origin ? url.pathname + url.search + url.hash : fallback;
  } catch {
    return fallback;
  }
}
