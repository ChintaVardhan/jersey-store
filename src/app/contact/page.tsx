import { ContactForm } from "@/components/contact-form";

export const metadata = { title: "Contact" };

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-20 pt-28">
      <h1 className="font-display text-4xl tracking-tight">Contact</h1>
      <p className="mt-4 text-sm text-neutral-700">
        Email: hello@jerseystore.com
        <br />
        IG / TikTok: @jerseystore
        <br />
        {/* TODO: replace with real support channels */}
      </p>
      <ContactForm />
    </div>
  );
}
