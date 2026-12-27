import { Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import client, { errorMessage } from "../api/client.js";
import RoadmapCard from "../components/RoadmapCard.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function Dashboard() {
  const { user } = useAuth();
  const { site } = useLanguage();
  const [roadmaps, setRoadmaps] = useState([]);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [recentError, setRecentError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError(""); setRecentError("");
    try {
      const { data } = await client.get("/roadmaps");
      setRoadmaps(data);
      const results = await Promise.allSettled(data.map((roadmap) => client.get(`/roadmaps/${roadmap.id}`)));
      if (results.some((result) => result.status === "rejected")) setRecentError(true);
      setRecent(results.flatMap((result) => result.status === "fulfilled" ? result.value.data.steps.map((step) => ({ ...step, roadmapTitle: result.value.data.title, roadmapId: result.value.data.id })) : [])
        .sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || "")).slice(0, 5));
    } catch (requestError) { setError(errorMessage(requestError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  async function remove(roadmap) {
    if (!window.confirm(site.deleteRoadmapConfirm(roadmap.title))) return;
    try { await client.delete(`/roadmaps/${roadmap.id}`); await load(); }
    catch (requestError) { setError(errorMessage(requestError)); }
  }
  const steps = roadmaps.reduce((sum, roadmap) => sum + Number(roadmap.step_count || 0), 0);
  const done = roadmaps.reduce((sum, roadmap) => sum + Number(roadmap.completed_count || 0), 0);
  const overall = steps ? Math.round(done * 100 / steps) : 0;
  return <main className="page dashboard-page"><div className="section-heading"><div><div className="eyebrow">{site.workspace}</div><h1>{site.welcome(user.username)}</h1><p>{site.keepMoving}</p></div><Link className="button primary" to="/roadmaps/new"><Plus size={17} /> {site.newRoadmap}</Link></div>
    {error && <p className="error-box" role="alert">{error}</p>}
    {loading ? <p role="status">{site.loadingYourRoadmaps}</p> : <><div className="stats"><div><small>{site.yourRoadmaps}</small><strong>{roadmaps.length}</strong></div><div><small>{site.stepsCompleted}</small><strong>{done} / {steps}</strong></div><div><small>{site.overallProgress}</small><strong>{overall}%</strong></div></div>
      <section><div className="section-heading"><h2>{site.yourRoadmaps}</h2></div>{roadmaps.length ? <div className="card-grid">{roadmaps.map((roadmap) => <RoadmapCard key={roadmap.id} roadmap={roadmap} actions={<><Link className="text-link" to={`/roadmaps/${roadmap.id}/edit`}>{site.edit}</Link><button className="text-danger" onClick={() => remove(roadmap)}>{site.delete}</button></>} />)}</div> : <div className="empty-state">{site.noRoadmaps} <Link className="text-link" to="/roadmaps/new">{site.createFirst}</Link>.</div>}</section>
      <section className="recent-section"><h2>{site.recentSteps}</h2>{recentError && <p className="error-box" role="alert">{site.recentError}</p>}{recent.length ? <ul className="recent-list">{recent.map((step) => <li key={step.id}><Link to={`/roadmaps/${step.roadmapId}`}>{step.title}</Link><span>{step.roadmapTitle} · {site[step.status] || step.status}</span></li>)}</ul> : <p className="muted">{site.noRecent}</p>}</section></>}
  </main>;
}
