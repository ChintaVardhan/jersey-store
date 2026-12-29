"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/" })}
      className="shrink-0 border border-black px-3 py-2 text-[10px] uppercase tracking-[0.16em] hover:bg-lime"
    >
      Sign out
    </button>
  );
}
