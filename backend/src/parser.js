import * as cheerio from "cheerio";

const userAgent = "Mozilla/5.0 (compatible; DocCompass/1.0)";

export async function parseUrl(url) {
  let parsedUrl;

  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("A valid HTTP or HTTPS URL is required");
  }

  if (!["http:", "https:"].includes(parsedUrl.protocol) || !parsedUrl.hostname) {
    throw new Error("A valid HTTP or HTTPS URL is required");
  }

  const response = await fetch(url, {
    headers: {
      "User-Agent": userAgent,
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch URL: ${response.status} ${response.statusText}`.trim());
  }

  const html = await response.text();
  const $ = cheerio.load(html);
  const title = $("title").first().text().trim() || url;

  $("script, style, nav, footer, header, noscript, svg, aside").remove();

  const headings = $("h1, h2, h3")
    .map((_, element) => ({
      level: Number(element.tagName.slice(1)),
      text: $(element).text().replace(/\s+/g, " ").trim(),
      anchor: $(element).attr("id") ?? null,
    }))
    .get();

  const content = $("main").first().length
    ? $("main").first()
    : $("article").first().length
      ? $("article").first()
      : $("body");
  const text = content.text().replace(/\s+/g, " ").trim().slice(0, 25000);

  return {
    url,
    title,
    headings,
    text,
  };
}
