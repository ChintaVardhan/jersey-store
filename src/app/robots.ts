import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const base = appUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/super-admin", "/staff", "/account", "/checkout", "/api/"] },
    sitemap: `${base}/sitemap.xml`,
  };
}
