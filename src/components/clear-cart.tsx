"use client";

import { useEffect } from "react";
import { useCartStore } from "@/store/cart-store";

/** Empties the bag after a payment that finished on another site. */
export function ClearCart() {
  const clear = useCartStore((s) => s.clear);
  useEffect(() => clear(), [clear]);
  return null;
}
