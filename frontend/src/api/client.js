import axios from "axios";

export const tokenKey = "doc-compass-token";

const client = axios.create({
  baseURL: (import.meta.env?.VITE_API_URL || "/api").replace(/\/$/, ""),
});

client.interceptors.request.use((config) => {
  const token = localStorage.getItem(tokenKey);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(undefined, (error) => {
  if (error.response?.status === 401 && error.config?.headers?.Authorization) {
    localStorage.removeItem(tokenKey);
    window.dispatchEvent(new Event("doc-compass-session-expired"));
  }
  return Promise.reject(error);
});

export function errorMessage(error) {
  return error.response?.data?.error || error.message || "Something went wrong.";
}

export default client;
