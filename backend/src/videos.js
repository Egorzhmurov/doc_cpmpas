const api = "https://www.googleapis.com/youtube/v3";

const genericWords = new Set(["the", "a", "an", "and", "for", "how", "to", "learn", "learning", "tutorial", "introduction", "basics", "для", "як", "урок", "основи", "вступ", "українською"]);
const fillerWords = new Set(["try", "it", "спробувати", "пробуем", "пробуємо"]);

export class VideoRateLimitError extends Error {
  constructor() {
    super("Video provider rate limit reached");
  }
}

export function createVideoSearchCache(searcher = searchVideos, now = Date.now) {
  const entries = new Map();
  let activeKey;
  return (input) => {
    if (activeKey !== input.key) {
      entries.clear();
      activeKey = input.key;
    }
    const cacheKey = JSON.stringify([input.title, input.topic, input.topicUk, input.language]);
    const cached = entries.get(cacheKey);
    if (cached && (cached.pending || cached.expires > now())) {
      entries.delete(cacheKey);
      entries.set(cacheKey, cached);
      return cached.pending || Promise.resolve(cached.value);
    }
    entries.delete(cacheKey);
    if (entries.size >= 200) entries.delete(entries.keys().next().value);
    const entry = {};
    entries.set(cacheKey, entry);
    entry.pending = Promise.resolve().then(() => searcher(input)).then((value) => {
      if (activeKey === input.key && entries.get(cacheKey) === entry) {
        entry.value = value;
        entry.expires = now() + 10 * 60 * 1000;
        entry.pending = null;
      }
      return value;
    }, (error) => {
      if (entries.get(cacheKey) === entry) entries.delete(cacheKey);
      throw error;
    });
    return entry.pending;
  };
}

function words(value) {
  return value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

function clearlyDifferentTitle(title, language) {
  if (language === "en") return /[\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(title);
  return /[ыэъё]/iu.test(title) || /(?:^|[^\p{L}])(как|что|это|уроки|обучение|начинающих)(?=$|[^\p{L}])/iu.test(title);
}

function searchPhrase(rawPhrase) {
  const seen = new Set();
  return rawPhrase.trim().slice(0, 100).split(/\s+/u).filter((part) => {
    const word = part.toLocaleLowerCase();
    if (fillerWords.has(word) || seen.has(word)) return false;
    seen.add(word);
    return true;
  }).slice(0, 4).join(" ") || rawPhrase;
}

function matchesWord(left, right) {
  if (left === right) return true;
  const shorter = left.length < right.length ? left : right;
  const longer = left.length < right.length ? right : left;
  if (shorter.length >= 5 && longer === `${shorter}s`) return true;
  return /[\p{Script=Cyrillic}]/u.test(shorter) && shorter.length >= 7 &&
    longer.startsWith(shorter.slice(0, -2));
}

function relevantTitle(title, phrase, fallbackPhrase) {
  const titleWords = words(title);
  const groups = [phrase, fallbackPhrase].filter(Boolean).map((text) =>
    [...new Set(words(text).filter((word) => !genericWords.has(word)))]);
  return groups.some((terms) => {
    if (!terms.length) return false;
    const matches = (term) => titleWords.some((word) => matchesWord(term, word));
    return matches(terms[0]) || terms.slice(1).filter(matches).length >= 2;
  });
}

export async function searchVideos({ title, topic, topicUk, language, key }, fetcher = fetch) {
  const headers = { "x-goog-api-key": key };
  const phrase = searchPhrase(language === "uk" && topicUk ? topicUk : topic || title);
  const fallbackPhrase = language === "uk" && topicUk && topic ? searchPhrase(topic) : "";
  const suffix = language === "uk" ? "українською" : "tutorial";
  const request = async (url) => {
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(10000), redirect: "error" });
    if (!response.ok) {
      if (response.status === 429) throw new VideoRateLimitError();
      if (response.status === 403) {
        const body = await response.json().catch(() => null);
        const reason = body?.error?.errors?.[0]?.reason;
        if (["quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded", "userRateLimitExceeded"].includes(reason)) {
          throw new VideoRateLimitError();
        }
      }
      throw new Error("Video provider request failed");
    }
    return response.json();
  };
  const phrases = [...new Set([phrase, fallbackPhrase].filter(Boolean))];
  for (const candidate of phrases) {
    const query = words(candidate).includes(suffix) ? candidate : `${candidate} ${suffix}`;
    const search = new URL(`${api}/search`);
    search.search = new URLSearchParams({
      part: "snippet", type: "video", order: "relevance", maxResults: "25",
      relevanceLanguage: language, q: query,
    });
    const found = await request(search);
    if (!Array.isArray(found.items)) throw new Error("Invalid video search response");
    const ids = found.items.map((item) => item?.id?.videoId)
      .filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id));
    if (!ids.length) continue;
    const details = new URL(`${api}/videos`);
    details.search = new URLSearchParams({ part: "snippet", id: ids.join(","), maxResults: "25" });
    const videos = await request(details);
    if (!Array.isArray(videos.items)) throw new Error("Invalid video details response");
    const matches = videos.items.flatMap((item) => {
      const snippet = item?.snippet;
      const audio = (snippet?.defaultAudioLanguage || "").toLowerCase().split("-")[0];
      const metadata = (snippet?.defaultLanguage || "").toLowerCase().split("-")[0];
      const declared = audio || metadata;
      if (!ids.includes(item.id) || (declared && declared !== language) || typeof snippet?.title !== "string" ||
          typeof snippet?.channelTitle !== "string" || typeof snippet?.publishedAt !== "string" ||
          !Number.isFinite(Date.parse(snippet.publishedAt)) || Date.parse(snippet.publishedAt) > Date.now() ||
          !relevantTitle(snippet.title, phrase, fallbackPhrase) ||
          (!declared && clearlyDifferentTitle(snippet.title, language))) return [];
      return [{
        id: item.id, title: snippet.title, channel: snippet.channelTitle,
        publishedAt: snippet.publishedAt, url: `https://www.youtube.com/watch?v=${item.id}`,
        languageStatus: audio ? "audio" : metadata ? "metadata" : "unknown",
      }];
    }).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 8);
    if (matches.length) return matches;
  }
  return [];
}
