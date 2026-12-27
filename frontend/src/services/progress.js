import client, { tokenKey } from "../api/client.js";

const visitorKey = "doc-compass-visitor";

export function progressHeaders() {
  if (localStorage.getItem(tokenKey)) return {};
  let token = localStorage.getItem(visitorKey);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(visitorKey, token);
  }
  return { "X-Doc-Compass-Visitor": token };
}

async function request(method, path, body) {
  try {
    const { data } = await client.request({ method, url: path, data: body, headers: progressHeaders() });
    if (!Array.isArray(data?.completed) || !Array.isArray(data?.favorites) ||
        !["documents", "total", "completed"].every((key) => Number.isSafeInteger(data?.analytics?.[key]) && data.analytics[key] >= 0)) {
      throw new Error("Invalid progress response");
    }
    return data;
  } catch (error) {
    const code = error.response?.data?.code === "DOCUMENT_EXPIRED" ? "documentExpired" : "progressUnavailable";
    throw Object.assign(new Error("Progress request failed"), { code });
  }
}

export const loadProgress = (documentId) => request("post", "/analyzer/progress/load", { documentId });
export const saveProgress = (documentId, topicId, field, value) =>
  request("put", "/analyzer/progress", { documentId, topicId, field, value });

export async function loadRoadmapProgress(roadmapId, signal) {
  const { data } = await client.get(`/roadmap-progress/${roadmapId}`, { headers: progressHeaders(), signal });
  if (!Array.isArray(data?.statuses) || !data.statuses.every((item) =>
    Number.isSafeInteger(item.step_id) && ["todo", "in_progress", "done"].includes(item.status))) {
    throw new Error("Invalid progress response");
  }
  return data.statuses;
}

export async function saveRoadmapProgress(roadmapId, stepId, status) {
  const { data } = await client.put(`/roadmap-progress/${roadmapId}/steps/${stepId}`, { status }, { headers: progressHeaders() });
  if (data?.status !== status) throw new Error("Invalid progress response");
}
