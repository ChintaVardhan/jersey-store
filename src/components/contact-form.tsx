"use client";

import { FormEvent, useState } from "react";

const field = "w-full border border-neutral-300 px-3 py-2 outline-none focus:border-black";

export function ContactForm() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setLoading(true);
    setMessage("");
    setError("");
    const res = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (res?.ok) {
      setMessage(data?.message || "Message sent.");
      form.reset();
    } else {
      setError(data?.error || "Could not send your message. Please try again.");
    }
    setLoading(false);
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 space-y-3">
      <input name="name" aria-label="Name" required minLength={2} maxLength={80} placeholder="Name" className={field} />
      <input name="email" aria-label="Email" type="email" required placeholder="Email" className={field} />
      <textarea
        name="message"
        aria-label="Message"
        required
        minLength={5}
        maxLength={3000}
        rows={5}
        placeholder="Message"
        className={field}
      />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {message ? <p className="border border-lime bg-lime/30 px-3 py-2 text-sm">{message}</p> : null}
      <button
        type="submit"
        disabled={loading}
        className="bg-black px-5 py-3 text-[11px] uppercase tracking-widest text-lime disabled:opacity-60"
      >
        {loading ? "Sending…" : "Send"}
      </button>
    </form>
  );
}
