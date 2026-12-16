import type { APIRoute } from "astro";

import { withBase } from "@/shared/lib/routing";

export const GET: APIRoute = ({ site }) => {
  const urls = ["", "help/", "privacy/"].map(
    (path) => `<url><loc>${new URL(withBase(path), site).href}</loc></url>`,
  );

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${urls.join("\n  ")}
</urlset>`,
    { headers: { "Content-Type": "application/xml" } },
  );
};
