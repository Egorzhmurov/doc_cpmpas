import { ArrowUpRight, Bookmark, Check, CircleHelp } from "lucide-react";
import { sourceLink } from "../utils/graph.js";

export default function Roadmap({
  t, graph, result, selected, selectedId, completed, favorites, tab,
  onTabChange, onSelectTopic, onOpenMaterials, onToggleFavorite, progressDisabled, progressNote,
}) {
  const topics = tab === "favorites" ? graph.nodes.filter((node) => favorites.includes(node.id)) : graph.nodes;

  return (
    <aside className="roadmap">
      <div className="roadmap-header"><div><h2>{t.roadmap} <CircleHelp size={14} /></h2><p>{t.documentTopics}</p></div><span className="roadmap-badge">{completed.length}/{graph.nodes.length}</span></div>
      <div className="tabs"><button className={tab === "progress" ? "active" : ""} onClick={() => onTabChange("progress")}>{t.learning}</button><button className={tab === "favorites" ? "active" : ""} onClick={() => onTabChange("favorites")}>{t.favorites}</button></div>
      <p className="roadmap-description">{t.roadmapDescription}</p>
      <div className="roadmap-list">{topics.map((node, index) => <div className={`roadmap-item ${node.id === selectedId ? "selected" : ""}`} key={node.id}>
        <button type="button" className={`check-button ${completed.includes(node.id) ? "checked" : ""}`} onClick={() => onOpenMaterials(node.id)} title={t.openTopicMaterials} aria-label={`${t.openTopicMaterials}: ${node.label}`}>{completed.includes(node.id) && <Check size={12} />}</button>
        <button className="roadmap-topic" onClick={() => onSelectTopic(node.id)}><strong>{tab === "progress" ? `${index + 1}. ` : ""}{node.label}</strong><small>{node.summary || t.topic}</small></button>
        <button className={`favorite-button ${favorites.includes(node.id) ? "saved" : ""}`} disabled={progressDisabled} onClick={() => onToggleFavorite(node.id)} aria-label={`${favorites.includes(node.id) ? t.removeFavorite : t.addFavorite}: ${node.label}`}><Bookmark size={14} /></button>
      </div>)}{!topics.length && <p className="list-empty">{t.noTopics}</p>}</div>
      {result && selected?.anchor && <a className="source-link" href={sourceLink(result.source, selected.anchor)} target="_blank" rel="noreferrer">{t.openSource} <ArrowUpRight size={14} /></a>}
      <p className="roadmap-footer">{progressNote || t.progressNote}</p>
    </aside>
  );
}
