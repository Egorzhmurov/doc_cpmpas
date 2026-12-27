import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { errorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function Login() {
  const { site } = useLanguage();
  const [values, setValues] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  async function submit(event) {
    event.preventDefault();
    setSaving(true); setError("");
    try { await login(values); navigate(location.state?.from?.pathname || "/dashboard", { replace: true }); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setSaving(false); }
  }
  return <main className="page auth-page"><form className="auth-card form-stack" onSubmit={submit}><div className="eyebrow">{site.welcomeBack}</div><h1>{site.loginTitle}</h1><p>{site.loginHint}</p>
    <label>{site.email}<input type="email" autoComplete="email" required value={values.email} onChange={(event) => setValues({ ...values, email: event.target.value })} /></label>
    <label>{site.password}<input type="password" autoComplete="current-password" required value={values.password} onChange={(event) => setValues({ ...values, password: event.target.value })} /></label>
    {error && <p className="error-box" role="alert">{error}</p>}<button className="button primary" disabled={saving}>{saving ? site.loggingIn : site.logIn}</button><p>{site.newHere} <Link className="text-link" to="/register">{site.createAccount}</Link></p>
  </form></main>;
}
