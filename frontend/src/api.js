function apiError(code, message, detail = "") {
  const error = new Error(message);
  error.code = code;
  error.detail = detail;
  return error;
}

export async function analyzeUrl(url) {
  let response;
  try {
    response = await fetch("/api/analyze-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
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

export async function askTopic({ title, topic, summary, question }) {
  let response;
  try {
    response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, topic, summary, question }),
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
    throw apiError("serverError", data?.error || `Ошибка запроса (${response.status}).`, data?.error || String(response.status));
  }
  if (typeof data?.answer !== "string" || !data.answer.trim()) {
    throw apiError("emptyAnswer", "Сервер вернул пустой ответ.");
  }
  return data.answer;
}
