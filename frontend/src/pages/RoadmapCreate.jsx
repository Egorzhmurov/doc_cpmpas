import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import client, { errorMessage } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";

const initial = { title: "", description: "", category: "General", difficulty: "beginner", is_public: false };

export default function RoadmapCreate() {
  const { site } = useLanguage();
  const { id } = useParams();
  const [form, setForm] = useState(initial);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const { user } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!id) { setForm(initial); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true); setError(""); setUnavailable(false);
    client.get(`/roadmaps/${id}`, { signal: controller.signal }).then(({ data }) => {
      if (Number(data.user_id) !== Number(user.id)) {
        setError("ownerOnly");
        setUnavailable(true);
        return;
      }
      setForm({ title: data.title, description: data.description || "", category: data.category, difficulty: data.difficulty, is_public: Boolean(data.is_public) });
    }).catch((requestError) => { if (!controller.signal.aborted) { setError(errorMessage(requestError)); setUnavailable(true); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, user.id]);
  function change(event) { const { name, value, type, checked } = event.target; setForm({ ...form, [name]: type === "checkbox" ? checked : value }); }
  async function submit(event) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const { data } = id ? await client.put(`/roadmaps/${id}`, form) : await client.post("/roadmaps", form);
      navigate(`/roadmaps/${data.id}`);
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setSaving(false); }
  }
  if (loading) return <main className="page"><p role="status">{site.loadingRoadmap}</p></main>;
  if (unavailable) return <main className="page"><p className="error-box" role="alert">{error === "ownerOnly" ? site.ownerOnly : error}</p><Link className="text-link" to="/dashboard">{site.backDashboard}</Link></main>;
  return <main className="page narrow-page"><Link to={id ? `/roadmaps/${id}` : "/dashboard"} className="back-link">← {site.back}</Link><div className="eyebrow">{site.makeYours}</div><h1>{id ? site.editRoadmap : site.createRoadmap}</h1><p className="muted">{site.journey}</p>
    {error && <p className="error-box" role="alert">{error}</p>}
    <form className="form-stack panel" onSubmit={submit}><label>{site.title}<input name="title" value={form.title} onChange={change} maxLength="200" required /></label><label>{site.description}<textarea name="description" rows={4} value={form.description} onChange={change} /></label>
      <div className="form-grid"><label>{site.category}<input name="category" value={form.category} onChange={change} required /></label><label>{site.difficulty}<select name="difficulty" value={form.difficulty} onChange={change}><option value="beginner">{site.beginner}</option><option value="intermediate">{site.intermediate}</option><option value="advanced">{site.advanced}</option></select></label></div>
      <label className="checkbox"><input type="checkbox" name="is_public" checked={form.is_public} onChange={change} /> {site.sharePublic}</label>
      <div className="form-actions"><Link className="button secondary" to="/dashboard">{site.cancel}</Link><button className="button primary" disabled={saving}>{saving ? site.saving : id ? site.saveChanges : site.createRoadmapButton}</button></div>
    </form>
  </main>;
}
