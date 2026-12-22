import type { MetadataRoute } from "next";

const siteUrl = "https://linmuse.com";

// Crawlers blocked at both Cloudflare edge and robots.txt (V3.0.2 policy):
// - Amzn-SearchBot & Claude-SearchBot: staged restriction to control D1 read usage
// - Amazonbot, ClaudeBot, GPTBot, CCBot, Bytespider, Meta-ExternalAgent: AI training / non-essential scrapers
// Search engines & user-initiated assistants (Googlebot, Bingbot, Applebot, OAI-SearchBot,
// ChatGPT-User, Claude-User, PerplexityBot, Perplexity-User, Amzn-User) remain allowed under "*".
const BLOCKED_CRAWLERS = [
  "Amzn-SearchBot",
  "Claude-SearchBot",
  "Amazonbot",
  "ClaudeBot",
  "GPTBot",
  "CCBot",
  "Bytespider",
  "Meta-ExternalAgent",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      ...BLOCKED_CRAWLERS.map((userAgent) => ({
        userAgent,
        disallow: ["/"],
      })),
      {
        userAgent: "*",
        allow: [
          "/",
          "/catalog*",
          "/new-arrivals*",
          "/wholesale-guide*",
          "/contact*",
          "/catalog/*",
          "/_next/*",
          "/favicon.ico",
        ],
        disallow: [
          "/admin*",
          "/homepage-admin*",
          "/api/*",
          "/my-selection*",
          "/selection/s/*",
          "/*?*search=*",
          "/*?*taxonomy=*",
          "/*?*brands=*",
          "/*?*brand=*",
          "/*?*sort=*",
          "/*?*categories=*",
          "/*?*subcategories=*",
          "/*?*model=*",
          "/*?*from=*",
        ],
      },
    ],
    sitemap: [`${siteUrl}/sitemap.xml`, `${siteUrl}/sitemap-products.xml`],
  };
}
