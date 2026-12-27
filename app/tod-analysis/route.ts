import { readFile } from "node:fs/promises";
import path from "node:path";

// Serve the dashboard as its own document so its global styles and DOM
// handlers stay isolated from the site's React layout and calculator.
export const dynamic = "force-static";

export async function GET() {
  const html = await readFile(
    path.join(process.cwd(), "app/tod-analysis/index.html"),
    "utf8",
  );
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
