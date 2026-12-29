import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/env";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const products = await prisma.product.findMany({ select: { slug: true, updatedAt: true } });

  const staticRoutes = [
    "",
    "/shop",
    "/custom",
    "/drops",
    "/shipping",
    "/returns",
    "/size-guide",
    "/contact",
    "/faq",
  ].map((path) => ({
    url: `${base}${path}`,
    lastModified: new Date(),
  }));

  return [
    ...staticRoutes,
    ...products.map((p) => ({
      url: `${base}/product/${p.slug}`,
      lastModified: p.updatedAt,
    })),
  ];
}
