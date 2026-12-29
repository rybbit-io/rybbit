import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = "https://rybbit.com";

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/openapi.json", "/api/openapi.json", "/llms.txt", "/llms-full.txt", "/sitemap.xml", "/og/image.png"],
        disallow: [
          "/api/",
          "/_next/",
          "/static/",
          "/*.json$",
          "/*?*", // URLs with query parameters
          "/404",
        ],
      },
      {
        // Link-card crawler: OG image URLs carry query params, which "/*?*" above blocks
        userAgent: "Twitterbot",
        allow: "/",
      },
      {
        userAgent: "Googlebot",
        allow: "/",
      },
      {
        userAgent: "Bingbot",
        allow: "/",
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
