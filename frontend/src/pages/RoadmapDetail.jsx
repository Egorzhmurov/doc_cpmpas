import { Copy, Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import client, { errorMessage } from "../api/client.js";
import ProgressBar from "../components/ProgressBar.jsx";
import StepItem from "../components/StepItem.jsx";
import StepModal from "../components/StepModal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";
import { loadRoadmapProgress, saveRoadmapProgress } from "../services/progress.js";

export default function RoadmapDetail() {
  const { site, t } = useLanguage();
  const { id } = useParams();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [roadmap, setRoadmap] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [modalError, setModalError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (signal) => {
    setLoading(true); setError(""); setRoadmap(null);
    try {
      const { data } = await client.get(`/roadmaps/${id}`, { signal });
      if (!user || Number(data.user_id) !== Number(user.id)) {
        const statuses = await loadRoadmapProgress(id, signal);
        const byStep = new Map(statuses.map((item) => [item.step_id, item.status]));
        data.steps = data.steps.map((item) => ({ ...item, status: byStep.get(item.id) || "todo" }));
      }
      setRoadmap(data);
    }
    catch (requestError) { if (!signal?.aborted) setError(errorMessage(requestError)); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [id, user?.id]);
  useEffect(() => {
    if (authLoading) return undefined;
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, authLoading]);

  const owner = user && roadmap && Number(user.id) === Number(roadmap.user_id);
  const steps = roadmap?.steps || [];
  const progress = steps.length ? steps.filter((step) => step.status === "done").length * 100 / steps.length : 0;
  async function changeStatus(step, status) {
    if (busy) return;
    setBusy(true); setError("");
    setRoadmap((current) => current && String(current.id) === id ? { ...current, steps: current.steps.map((item) => item.id === step.id ? { ...item, status } : item) } : current);
    try {
      if (owner) await client.patch(`/steps/${step.id}/status`, { status });
      else await saveRoadmapProgress(id, step.id, status);
    }
    catch (requestError) {
      setRoadmap((current) => current && String(current.id) === id ? { ...current, steps: current.steps.map((item) => item.id === step.id ? step : item) } : current);
      setError(errorMessage(requestError));
    } finally { setBusy(false); }
  }
  async function saveStep(values) {
    setBusy(true); setModalError("");
    try {
      if (modal.step) await client.put(`/steps/${modal.step.id}`, values);
      else await client.post(`/roadmaps/${id}/steps`, values);
      setModal(null);
      await load();
    } catch (requestError) { setModalError(errorMessage(requestError)); }
    finally { setBusy(false); }
  }
  async function deleteStep(step) {
    if (busy || !window.confirm(site.deleteStepConfirm(step.title))) return;
    setBusy(true); setError("");
    try { await client.delete(`/steps/${step.id}`); await load(); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setBusy(false); }
  }
  async function clone() {
    if (!user) { navigate("/login", { state: { from: { pathname: `/roadmaps/${id}` } } }); return; }
    setBusy(true); setError("");
    try { const { data } = await client.post(`/roadmaps/${id}/clone`); navigate(`/roadmaps/${data.id}`); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setBusy(false); }
  }
  if (loading || authLoading) return <main className="page"><p role="status">{site.loadingRoadmap}</p></main>;
  if (!roadmap) return <main className="page"><p className="error-box" role="alert">{error || site.roadmapNotFound}</p><Link className="text-link" to="/">{site.exploreRoadmaps}</Link></main>;
  return <main className="page detail-page"><Link to={owner ? "/dashboard" : "/"} className="back-link">← {owner ? site.dashboard : site.explore}</Link>
    <div className="section-heading detail-heading"><div><div className="eyebrow">{roadmap.category} · {site[roadmap.difficulty] || roadmap.difficulty} · {roadmap.is_public ? site.public : site.private}</div><h1>{roadmap.title}</h1><p>{roadmap.description}</p></div>
      <div className="detail-actions">{owner ? <><Link className="button secondary" to={`/roadmaps/${id}/edit`}><Pencil size={16} /> {site.editRoadmap}</Link><button className="button primary" onClick={() => { setModalError(""); setModal({ step: null }); }}><Plus size={16} /> {site.addStep}</button></> : Boolean(roadmap.is_public) && <button className="button primary" onClick={clone} disabled={busy}><Copy size={16} /> {site.cloneRoadmap}</button>}</div>
    </div>
    {error && <p className="error-box" role="alert">{error}</p>}
    <div className="panel detail-progress"><ProgressBar value={progress} /><small>{site.progressCount(steps.filter((step) => step.status === "done").length, steps.length)}</small></div>
    {!owner && <p className="muted">{user ? t.progressAccount : t.progressGuest}</p>}
    <section><div className="section-heading"><h2>{site.steps}</h2><span className="muted">{steps.length} {site.total}</span></div>{steps.length ? <ol className="step-list">{steps.map((step) => <StepItem key={step.id} step={step} editable={Boolean(owner) && !busy} canChangeStatus={!busy} onStatus={changeStatus} onEdit={(item) => { setModalError(""); setModal({ step: item }); }} onDelete={deleteStep} />)}</ol> : <div className="empty-state">{owner ? site.noStepsOwner : site.noSteps}</div>}</section>
    {modal && <StepModal key={modal.step?.id || "new"} step={modal.step} initialPosition={Math.max(-1, ...steps.map((step) => step.position)) + 1} onSave={saveStep} onClose={() => setModal(null)} saving={busy} error={modalError} />}
  </main>;
}
