import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatInr(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatUsd(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function editionLabel(edition: string) {
  switch (edition) {
    case "FAN_EDITION":
      return "Fan Edition";
    case "MASTER_COPY":
      return "Master Copy";
    case "CUSTOM_BUILD":
      return "Custom Build";
    default:
      return edition;
  }
}

export function parseJsonArray(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function parseImageColors(value: string): {
  primary: string;
  secondary: string;
  accent: string;
} {
  try {
    const parsed = JSON.parse(value);
    return {
      primary: parsed.primary ?? "#111",
      secondary: parsed.secondary ?? "#fff",
      accent: parsed.accent ?? "#C6FF3D",
    };
  } catch {
    return { primary: "#111", secondary: "#fff", accent: "#C6FF3D" };
  }
}

/** Empty strings from admin-created products must not be treated as image URLs. */
export function hasProductImage(image?: string | null): image is string {
  return Boolean(image && image.trim());
}

export function addBusinessDays(days: number) {
  const date = new Date();
  for (let left = days; left > 0; ) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() !== 0 && date.getDay() !== 6) left -= 1;
  }
  return date;
}

export const MAX_ITEM_QTY = 10;
export const PATCH_FEE_INR = 199;
export const FREE_SHIPPING_INR = 2499;
export const SHIPPING_FEE_INR = 99;
