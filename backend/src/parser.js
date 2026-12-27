import { Parser } from "htmlparser2";
import { fetchDocument } from "./document-fetch.js";

const noise = new Set(["script", "style", "nav", "footer", "header", "noscript", "svg", "aside"]);

function append(target, value, limit) {
  if (target.text.length >= limit + 1) return;
  let text = value.replace(/\s+/g, " ");
  if (target.text.endsWith(" ") && text.startsWith(" ")) text = text.slice(1);
  target.text += text.slice(0, limit + 1 - target.text.length);
}

export async function parseUrl(url, dependencies) {
  const { html } = await fetchDocument(url, dependencies);
  const title = { text: "" };
  const body = { text: "", found: false };
  const main = { text: "", found: false };
  const article = { text: "", found: false };
  const headings = [];
  let depth = 0;
  let noiseDepth = 0;
  let titleDepth = 0;
  let bodyDepth = 0;
  let mainDepth = 0;
  let articleDepth = 0;
  let currentHeading = null;
  let headingDepth = 0;
  const parser = new Parser({
    onopentag(name, attrs) {
      depth++;
      if (noiseDepth) return;
      if (noise.has(name)) { noiseDepth = depth; return; }
      if (name === "title" && !titleDepth && !title.text) titleDepth = depth;
      if (name === "body" && !body.found) { body.found = true; bodyDepth = depth; }
      if (name === "main" && !main.found) { main.found = true; mainDepth = depth; }
      if (name === "article" && !article.found) { article.found = true; articleDepth = depth; }
      if (/^h[1-3]$/.test(name) && headings.length < 200 && !currentHeading) {
        currentHeading = { level: Number(name[1]), text: "", anchor: attrs.id?.length <= 1000 ? attrs.id : null };
        headings.push(currentHeading);
        headingDepth = depth;
      }
    },
    ontext(text) {
      if (noiseDepth) return;
      if (titleDepth) append(title, text, 500);
      if (bodyDepth) append(body, text, 25000);
      if (mainDepth) append(main, text, 25000);
      if (articleDepth) append(article, text, 25000);
      if (currentHeading) append(currentHeading, text, 500);
    },
    onclosetag() {
      if (noiseDepth === depth) noiseDepth = 0;
      if (titleDepth === depth) titleDepth = 0;
      if (bodyDepth === depth) bodyDepth = 0;
      if (mainDepth === depth) mainDepth = 0;
      if (articleDepth === depth) articleDepth = 0;
      if (headingDepth === depth) { currentHeading = null; headingDepth = 0; }
      depth--;
    },
  }, { decodeEntities: true });
  parser.end(html);
  return {
    url,
    title: title.text.trim().slice(0, 500) || url,
    headings: headings.map((heading) => ({ ...heading, text: heading.text.trim().slice(0, 500) })),
    text: (main.found ? main.text : article.found ? article.text : body.text).trim().slice(0, 25000),
  };
}
