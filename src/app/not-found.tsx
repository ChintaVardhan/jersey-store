import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-4 pb-20 pt-32 text-center">
      <h1 className="font-display text-4xl tracking-tight">Page not found</h1>
      <p className="mt-3 text-neutral-600">This kit or page is not on the rack.</p>
      <Link href="/shop" className="mt-6 inline-block bg-black px-5 py-3 text-[11px] uppercase tracking-widest text-lime">
        Shop kits
      </Link>
    </div>
  );
}
