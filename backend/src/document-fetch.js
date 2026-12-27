import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";

const maxBytes = 2 * 1024 * 1024;
const maxRedirects = 5;
const timeoutMs = 15000;

export class DocumentFetchError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function publicAddress(address) {
  if (!isIP(address)) return false;
  const parsed = ipaddr.parse(address);
  if (parsed.kind() === "ipv6" && (parsed.isIPv4MappedAddress() || parsed.match(ipaddr.parse("::"), 96))) return false;
  return parsed.range() === "unicast";
}

function validateUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new DocumentFetchError("A valid HTTP or HTTPS URL is required"); }
  if (!["http:", "https:"].includes(url.protocol) || !url.hostname || url.username || url.password || url.href.length > 2048) {
    throw new DocumentFetchError("A valid HTTP or HTTPS URL without credentials is required");
  }
  if (url.port && !["80", "443"].includes(url.port)) {
    throw new DocumentFetchError("Documentation URLs must use port 80 or 443");
  }
  return url;
}

async function resolvePublic(url, lookup, signal) {
  if (signal.aborted) throw new DocumentFetchError("Document request timed out", 504);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const literalFamily = isIP(host);
  let addresses;
  if (literalFamily) addresses = [{ address: host, family: literalFamily }];
  else {
    try {
      addresses = await Promise.race([
        lookup(host, { all: true, verbatim: true }),
        new Promise((_, reject) => signal.addEventListener("abort", () => reject(new DocumentFetchError("Document request timed out", 504)), { once: true })),
      ]);
    } catch (error) {
      if (error instanceof DocumentFetchError) throw error;
      throw new DocumentFetchError("Could not resolve the documentation host", 502);
    }
  }
  if (!addresses.length || addresses.some(({ address, family }) => !publicAddress(address) || isIP(address) !== family)) {
    throw new DocumentFetchError("Documentation URL must resolve only to public IP addresses");
  }
  return addresses[0];
}

function requestPage(url, address, signal, request) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; DocCompass/1.0)", Accept: "text/html, application/xhtml+xml", "Accept-Encoding": "identity" },
      agent: false,
      family: address.family,
      lookup: (_hostname, _options, callback) => callback(null, address.address, address.family),
      signal,
    }, (response) => {
      const status = response.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const location = response.headers.location;
        response.destroy();
        if (!location) return reject(new DocumentFetchError("Documentation redirect is missing a location", 502));
        return resolve({ redirect: location });
      }
      if (status < 200 || status >= 300) {
        response.destroy();
        return reject(new DocumentFetchError(`Documentation server returned HTTP ${status}`, 502));
      }
      const type = (response.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      if (type && !["text/html", "application/xhtml+xml"].includes(type)) {
        response.destroy();
        return reject(new DocumentFetchError("Documentation URL must return HTML", 415));
      }
      const encoding = (response.headers["content-encoding"] || "identity").toLowerCase();
      if (encoding !== "identity") {
        response.destroy();
        return reject(new DocumentFetchError("Compressed documentation responses are not supported", 415));
      }
      if (Number(response.headers["content-length"]) > maxBytes) {
        response.destroy();
        return reject(new DocumentFetchError("Documentation page exceeds the 2 MiB limit", 413));
      }
      const chunks = [];
      let size = 0;
      response.on("data", (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          reject(new DocumentFetchError("Documentation page exceeds the 2 MiB limit", 413));
          response.destroy();
        } else chunks.push(chunk);
      });
      response.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8") }));
      response.on("error", () => reject(new DocumentFetchError("Could not read the documentation page", 502)));
      response.on("aborted", () => reject(new DocumentFetchError("Documentation response was interrupted", 502)));
    });
    req.on("error", () => reject(signal.aborted
      ? new DocumentFetchError("Document request timed out", 504)
      : new DocumentFetchError("Could not fetch the documentation page", 502)));
    req.end();
  });
}

export async function fetchDocument(value, dependencies = {}) {
  const lookup = dependencies.lookup || dnsLookup;
  const requests = { "http:": dependencies.requestHttp || http.request, "https:": dependencies.requestHttps || https.request };
  const signal = dependencies.signal || AbortSignal.timeout(timeoutMs);
  let url = validateUrl(value);
  for (let count = 0; count <= maxRedirects; count++) {
    const address = await resolvePublic(url, lookup, signal);
    const result = await requestPage(url, address, signal, requests[url.protocol]);
    if (result.html !== undefined) return { url: url.href, html: result.html };
    if (count === maxRedirects) throw new DocumentFetchError("Too many documentation redirects", 502);
    let destination;
    try { destination = new URL(result.redirect, url); } catch { throw new DocumentFetchError("Invalid documentation redirect", 502); }
    if (url.protocol === "https:" && destination.protocol !== "https:") {
      throw new DocumentFetchError("Documentation redirects cannot downgrade HTTPS", 400);
    }
    url = validateUrl(destination);
  }
  throw new DocumentFetchError("Too many documentation redirects", 502);
}
