"use client";

import { useState } from "react";
import { useCartStore } from "@/store/cart-store";
import { parseJsonArray } from "@/lib/utils";

type Props = {
  product: {
    id: string;
    slug: string;
    name: string;
    priceInr: number;
    sizes: string;
    primary: string;
    secondary: string;
    image?: string;
    stock: number;
  };
  customName?: string;
  customNumber?: string;
  patches?: string;
  /** Shown instead of adding when something still has to be filled in. */
  blocked?: string;
};

export function AddToCart({ product, customName, customNumber, patches, blocked }: Props) {
  const sizes = parseJsonArray(product.sizes);
  const [size, setSize] = useState(sizes[2] || sizes[0] || "M");
  const [added, setAdded] = useState(false);
  const [note, setNote] = useState("");
  const soldOut = product.stock < 1;
  const addItem = useCartStore((s) => s.addItem);

  function buildItem() {
    return {
      productId: product.id,
      slug: product.slug,
      name: product.name,
      size,
      quantity: 1,
      priceInr: product.priceInr,
      primary: product.primary,
      secondary: product.secondary,
      image: product.image,
      customName,
      customNumber,
      patches,
    };
  }

  function ready() {
    setNote(blocked || "");
    return !blocked;
  }

  function add() {
    if (!ready()) return;
    addItem(buildItem());
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  }

  function buyNow() {
    if (!ready()) return;
    addItem(buildItem());
    // Full navigation — soft router.push can stall after cart persist
    window.location.assign("/checkout");
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-neutral-500">Size</p>
        <div className="flex flex-wrap gap-2">
          {sizes.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSize(s)}
              className={`min-h-11 min-w-11 border px-3 py-2 text-sm ${
                size === s ? "border-black bg-black text-lime" : "border-neutral-300 hover:border-black"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={add}
          disabled={soldOut}
          className="min-h-12 w-full border border-black py-3 text-[11px] font-semibold uppercase tracking-[0.22em] transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {soldOut ? "Sold out" : added ? "Added ✓" : "Add to bag"}
        </button>
        <button
          type="button"
          onClick={buyNow}
          disabled={soldOut}
          className="min-h-12 w-full bg-black py-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-lime transition hover:bg-neutral-900 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Buy now
        </button>
      </div>
      {note && blocked ? <p className="text-sm text-red-600">{note}</p> : null}
    </div>
  );
}
