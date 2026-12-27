import { useState } from "react";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function StepModal({ step, initialPosition = 0, onSave, onClose, saving, error }) {
  const { site } = useLanguage();
  const [form, setForm] = useState({
    title: step?.title || "", description: step?.description || "", resource_url: step?.resource_url || "",
    estimated_minutes: step?.estimated_minutes ?? 30, notes: step?.notes || "", position: step?.position ?? initialPosition,
  });
  function change(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }
  function submit(event) {
    event.preventDefault();
    onSave({ ...form, estimated_minutes: Number(form.estimated_minutes), position: Number(form.position) });
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="step-modal-title">
      <div className="section-heading"><h2 id="step-modal-title">{step ? site.editStep : site.addAStep}</h2><button type="button" aria-label={site.closeDialog} onClick={onClose}>×</button></div>
      <form className="form-stack" onSubmit={submit}>
        <label>{site.title}<input name="title" value={form.title} onChange={change} maxLength={200} required autoFocus /></label>
        <label>{site.description}<textarea name="description" value={form.description} onChange={change} rows={3} /></label>
        <label>{site.resourceUrl}<input name="resource_url" type="url" value={form.resource_url} onChange={change} placeholder="https://…" /></label>
        <div className="form-grid"><label>{site.estimatedMinutes}<input name="estimated_minutes" type="number" min="0" value={form.estimated_minutes} onChange={change} required /></label><label>{site.position}<input name="position" type="number" min="0" value={form.position} onChange={change} required /></label></div>
        <label>{site.notesMarkdown}<textarea name="notes" value={form.notes} onChange={change} rows={5} placeholder={site.notesPlaceholder} /></label>
        {error && <p className="error-box" role="alert">{error}</p>}
        <div className="form-actions"><button type="button" className="button secondary" onClick={onClose}>{site.cancel}</button><button className="button primary" disabled={saving}>{saving ? site.saving : site.saveStep}</button></div>
      </form>
    </section>
  </div>;
}
