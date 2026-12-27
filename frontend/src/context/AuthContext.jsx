import { createContext, useCallback, useContext, useEffect, useState } from "react";
import client, { errorMessage, tokenKey } from "../api/client.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");

  const refresh = useCallback(async () => {
    if (!localStorage.getItem(tokenKey)) {
      setUser(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setSessionError("");
    try {
      const { data } = await client.get("/auth/me");
      setUser(data);
    } catch (error) {
      if (error.response?.status !== 401) setSessionError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const expire = () => setUser(null);
    const sync = (event) => { if (event.key === tokenKey) refresh(); };
    window.addEventListener("doc-compass-session-expired", expire);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("doc-compass-session-expired", expire);
      window.removeEventListener("storage", sync);
    };
  }, [refresh]);

  async function authenticate(path, values) {
    const { data } = await client.post(path, values);
    localStorage.setItem(tokenKey, data.token);
    setSessionError("");
    setUser(data.user);
  }

  function logout() {
    localStorage.removeItem(tokenKey);
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, loading, sessionError, refresh, login: (values) => authenticate("/auth/login", values), register: (values) => authenticate("/auth/register", values), logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
