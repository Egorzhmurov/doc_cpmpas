const apiBase = (import.meta.env?.VITE_API_URL || "/api").replace(/\/$/, "");

function apiError(code, message, detail = "") {
  const error = new Error(message);
  error.code = code;
  error.detail = detail;
  return error;
}

export async function analyzeUrl(url, language) {
  let response;
  try {
    response = await fetch(`${apiBase}/analyze-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, ...(language ? { language } : {}) }),
    });
  } catch {
    throw apiError("networkError", "Could not reach the API. Make sure the backend is running.");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw apiError("invalidResponse", "The server returned an invalid response.");
  }

  if (!response.ok) {
    if (data?.code === "LLM_NOT_CONFIGURED") {
      throw apiError("llmNotConfigured", "The document analyzer is not configured.");
    }
    if (data?.code === "DOCUMENT_EMPTY") throw apiError("documentEmpty", "No readable document text was found.");
    throw apiError("serverError", data?.error || `Request failed (${response.status}).`, data?.error || String(response.status));
  }

  if (
    !data ||
    typeof data.title !== "string" ||
    !Array.isArray(data.nodes) ||
    !Array.isArray(data.edges) ||
    !data.nodes.every((node) =>
      node && typeof node.id === "string" && typeof node.label === "string" &&
      typeof node.summary === "string" &&
      (typeof node.anchor === "string" || node.anchor === null),
    ) ||
    !data.edges.every((edge) =>
      edge && typeof edge.source === "string" && typeof edge.target === "string",
    )
  ) {
    throw apiError("invalidGraph", "The server returned an invalid graph.");
  }

  const ids = new Set(data.nodes.map((node) => node.id));
  if (
    ids.size !== data.nodes.length ||
    data.edges.some((edge) => !ids.has(edge.source) || !ids.has(edge.target))
  ) {
    throw apiError("invalidConnections", "The server returned duplicate topics or invalid connections.");
  }

  return data;
}

export function isHttpUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export async function askTopic(input) {
  let response;
  try {
    response = await fetch(`${apiBase}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    throw apiError("networkError", "Не удалось подключиться к серверу. Проверьте, запущен ли backend.");
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw apiError("invalidResponse", "Сервер вернул некорректный ответ.");
  }
  if (!response.ok) {
    if (data?.code === "LLM_NOT_CONFIGURED") {
      throw apiError("llmNotConfigured", "The document analyzer is not configured.");
    }
    if (data?.code === "DOCUMENT_EXPIRED") throw apiError("documentExpired", "Document context expired.");
    throw apiError("serverError", data?.error || `Ошибка запроса (${response.status}).`, data?.error || String(response.status));
  }
  if (typeof data?.answer !== "string" || !data.answer.trim()) {
    throw apiError("emptyAnswer", "Сервер вернул пустой ответ.");
  }
  return data.answer;
}

export async function synthesizeOstap(text, signal) {
  let response;
  try {
    response = await fetch(`${apiBase}/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw apiError("networkError", "Could not reach the API.");
  }
  if (!response.ok) {
    let data;
    try { data = await response.json(); } catch { data = null; }
    const codes = {
      SPEECH_NOT_CONFIGURED: "ostapNotConfigured",
      SPEECH_AUTH_ERROR: "ostapAuthError",
      SPEECH_QUOTA: "ostapQuota",
      SPEECH_INVALID_TEXT: "ostapInvalidText",
    };
    throw apiError(codes[data?.code] || (response.status === 404 ? "ostapBackendOutdated" : response.status === 429 ? "ostapQuota" : "ostapError"), "Speech synthesis failed.");
  }
  if (!response.headers.get("content-type")?.toLowerCase().startsWith("audio/")) {
    throw apiError("ostapError", "Invalid audio response.");
  }
  const blob = await response.blob();
  if (!blob.size) throw apiError("ostapError", "Empty audio response.");
  return blob;
}

export async function searchVideos({ documentId, topicId, language }) {
  let response;
  try {
    response = await fetch(`${apiBase}/videos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId, topicId, language }),
    });
  } catch {
    throw apiError("networkError", "Could not reach the API.");
  }
  let data;
  try { data = await response.json(); } catch { throw apiError("invalidResponse", "Invalid response."); }
  if (!response.ok) {
    if (data?.code === "VIDEO_NOT_CONFIGURED") throw apiError("videoNotConfigured", "Video search is not configured.");
    if (data?.code === "VIDEO_RATE_LIMITED") throw apiError("videoRateLimited", "YouTube search is rate limited.");
    if (data?.code === "DOCUMENT_EXPIRED") throw apiError("documentExpired", "Document context expired.");
    throw apiError("serverError", data?.error || "Video search failed.", data?.error || String(response.status));
  }
  if (!Array.isArray(data?.videos) || !data.videos.every((video) =>
    typeof video.title === "string" && typeof video.channel === "string" &&
    typeof video.publishedAt === "string" && Number.isFinite(Date.parse(video.publishedAt)) &&
    ["audio", "metadata", "unknown"].includes(video.languageStatus) &&
    typeof video.id === "string" && /^[A-Za-z0-9_-]{11}$/.test(video.id) &&
    video.url === `https://www.youtube.com/watch?v=${video.id}`
  )) throw apiError("invalidResponse", "Invalid video response.");
  return data.videos;
}
