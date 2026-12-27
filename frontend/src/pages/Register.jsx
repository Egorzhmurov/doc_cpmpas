import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { errorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function Register() {
  const { site } = useLanguage();
  const [values, setValues] = useState({ username: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();
  async function submit(event) {
    event.preventDefault(); setSaving(true); setError("");
    try { await register(values); navigate("/dashboard", { replace: true }); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setSaving(false); }
  }
  function change(event) { setValues({ ...values, [event.target.name]: event.target.value }); }
  return <main className="page auth-page"><form className="auth-card form-stack" onSubmit={submit}><div className="eyebrow">{site.startJourney}</div><h1>{site.createAccount}</h1><p>{site.registerHint}</p>
    <label>{site.username}<input name="username" autoComplete="username" required value={values.username} onChange={change} /></label>
    <label>{site.email}<input name="email" type="email" autoComplete="email" required value={values.email} onChange={change} /></label>
    <label>{site.password}<input name="password" type="password" autoComplete="new-password" minLength="8" required value={values.password} onChange={change} /><small>{site.passwordHint}</small></label>
    {error && <p className="error-box" role="alert">{error}</p>}<button className="button primary" disabled={saving}>{saving ? site.creatingAccount : site.createAccountButton}</button><p>{site.alreadyAccount} <Link className="text-link" to="/login">{site.logIn}</Link></p>
  </form></main>;
}
