import { ArrowUpRight, Layers } from "lucide-react";
import { Link } from "react-router-dom";
import ProgressBar from "./ProgressBar.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function RoadmapCard({ roadmap, actions }) {
  const { site } = useLanguage();
  return <article className="roadmap-card">
    <div className="card-meta"><span>{roadmap.category}</span><span>{site[roadmap.difficulty] || roadmap.difficulty}</span></div>
    <Link className="card-title" to={`/roadmaps/${roadmap.id}`}>{roadmap.title}<ArrowUpRight size={18} /></Link>
    <p>{roadmap.description || site.noDescription}</p>
    {roadmap.author && <small>{site.by} {roadmap.author}</small>}
    {roadmap.author_username && <small>{site.by} {roadmap.author_username}</small>}
    <div className="card-count"><Layers size={15} /> {roadmap.step_count || 0} {site.stepsLabel} · {roadmap.completed_count || 0} {site.completed}</div>
    {roadmap.progress_percent != null && <ProgressBar value={roadmap.progress_percent} />}
    {actions && <div className="card-actions">{actions}</div>}
  </article>;
}
