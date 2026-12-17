import type { MetadataRoute } from "next";
import { catalog } from "../lib/catalog";
import { posts } from "../lib/blog";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.umbralcorporal.cl";
  const routes = [
    "",
    "/blog",
    "/beneficios",
    ...catalog.map(s=>`/servicios/${s.slug}`),
    "/agenda-masoterapia",
    "/contacto",
    "/politicas",
    "/newsletter",
    "/masoterapia-santiago",
    "/masoterapia-providencia",
    "/masoterapia-las-condes"
  ];
  const blogRoutes = posts.map((p) => `/blog/${p.slug}`);
  return [...routes, ...blogRoutes].map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: "weekly",
    priority: route === "" ? 1 : 0.8
  }));
}
