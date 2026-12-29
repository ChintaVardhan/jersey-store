"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { MAX_ITEM_QTY, PATCH_FEE_INR } from "@/lib/utils";

export type GuestCartItem = {
  productId: string;
  slug: string;
  name: string;
  size: string;
  quantity: number;
  priceInr: number;
  primary: string;
  secondary: string;
  image?: string;
  customName?: string;
  customNumber?: string;
  patches?: string;
};

type CartState = {
  items: GuestCartItem[];
  addItem: (item: GuestCartItem) => void;
  removeItem: (key: string) => void;
  updateQty: (key: string, quantity: number) => void;
  setPrices: (products: { id: string; priceInr: number }[]) => void;
  clear: () => void;
};

/** One bag line per kit, size and print. Patches change the price, so they count too. */
export function itemKey(i: GuestCartItem) {
  return JSON.stringify([i.productId, i.size, i.customName || "", i.customNumber || "", i.patches || ""]);
}

export function customLabel(i: Pick<GuestCartItem, "customName" | "customNumber" | "patches">) {
  return [[i.customName, i.customNumber && `#${i.customNumber}`].filter(Boolean).join(" "), i.patches]
    .filter(Boolean)
    .join(" · ");
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      addItem: (item) =>
        set((state) => {
          const key = itemKey(item);
          if (!state.items.some((i) => itemKey(i) === key)) return { items: [...state.items, item] };
          return {
            items: state.items.map((i) =>
              itemKey(i) === key
                ? { ...i, priceInr: item.priceInr, quantity: Math.min(MAX_ITEM_QTY, i.quantity + item.quantity) }
                : i
            ),
          };
        }),
      removeItem: (key) => set((state) => ({ items: state.items.filter((i) => itemKey(i) !== key) })),
      updateQty: (key, quantity) =>
        set((state) => ({
          items: state.items
            .map((i) => (itemKey(i) === key ? { ...i, quantity: Math.min(MAX_ITEM_QTY, quantity) } : i))
            .filter((i) => i.quantity > 0),
        })),
      setPrices: (products) =>
        set((state) => ({
          items: state.items.map((i) => {
            const product = products.find((p) => p.id === i.productId);
            return product ? { ...i, priceInr: product.priceInr + (i.patches ? PATCH_FEE_INR : 0) } : i;
          }),
        })),
      clear: () => set({ items: [] }),
    }),
    { name: "jersey-store-cart" }
  )
);

/**
 * The bag lives in the browser, so prices and stock can go out of date.
 * Refreshes prices and returns a problem per line, keyed by itemKey.
 */
export function useCartCheck() {
  const items = useCartStore((s) => s.items);
  const setPrices = useCartStore((s) => s.setPrices);
  const [stock, setStock] = useState<Map<string, number> | null>(null);
  const ids = [...new Set(items.map((i) => i.productId))].sort().join(",");

  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    fetch(`/api/products?ids=${ids}`)
      .then((res) => res.json())
      .then((data: { products: { id: string; priceInr: number; stock: number }[] }) => {
        if (cancelled) return;
        setPrices(data.products);
        setStock(new Map(data.products.map((p) => [p.id, p.stock])));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [ids, setPrices]);

  const problems = new Map<string, string>();
  if (stock) {
    for (const item of items) {
      const left = stock.get(item.productId);
      const wanted = items.filter((i) => i.productId === item.productId).reduce((n, i) => n + i.quantity, 0);
      if (left === undefined) problems.set(itemKey(item), "No longer sold. Remove it to check out.");
      else if (left === 0) problems.set(itemKey(item), "Sold out. Remove it to check out.");
      else if (wanted > left) problems.set(itemKey(item), `Only ${left} left.`);
    }
  }
  return problems;
}
