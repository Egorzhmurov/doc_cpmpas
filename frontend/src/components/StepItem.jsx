import { CheckCircle2, Circle, Clock3, Pencil, Trash2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { useLanguage } from "../context/LanguageContext.jsx";

const nextStatus = { todo: "in_progress", in_progress: "done", done: "todo" };
export default function StepItem({ step, editable, canChangeStatus = editable, onStatus, onEdit, onDelete }) {
  const { site } = useLanguage();
  const label = site[step.status] || step.status;
  return <li className="step-card">
    <div className="step-top">
      <button className={`status-button status-${step.status}`} type="button" disabled={!canChangeStatus} title={canChangeStatus ? site.changeStatus : label} aria-label={`${label}: ${step.title}${canChangeStatus ? `. ${site.changeStatus}` : ""}`} onClick={() => onStatus(step, nextStatus[step.status])}>
        {step.status === "done" ? <CheckCircle2 size={22} /> : step.status === "in_progress" ? <Clock3 size={22} /> : <Circle size={22} />}
      </button>
      <div className="step-content"><h3>{step.title}</h3><span className="step-status">{label} · {step.estimated_minutes} {site.minutes}</span>{step.description && <p>{step.description}</p>}
        {step.resource_url && <a className="text-link" href={step.resource_url}>{site.openResource} →</a>}
        {step.notes && <details><summary>{site.notes}</summary><div className="notes"><ReactMarkdown>{step.notes}</ReactMarkdown></div></details>}
      </div>
      {editable && <div className="step-actions"><button title={site.editStep} aria-label={site.editItem(step.title)} onClick={() => onEdit(step)}><Pencil size={17} /></button><button title={site.delete} aria-label={site.deleteItem(step.title)} onClick={() => onDelete(step)}><Trash2 size={17} /></button></div>}
    </div>
  </li>;
}
