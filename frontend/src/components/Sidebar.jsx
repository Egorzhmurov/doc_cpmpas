import { ChevronDown, FileText, Folder, Search, X } from "lucide-react";

export default function Sidebar({ t, graph, result, search, onSearchChange, selectedId, onSelectTopic }) {
  const visibleTopics = graph.nodes.filter((node) => node.label.toLowerCase().includes(search.toLowerCase()));

  return (
    <aside className="sidebar">
      <label className="search-field"><Search size={15} /><input placeholder={t.search} value={search} onChange={(event) => onSearchChange(event.target.value)} aria-label={t.search} />{search && <button onClick={() => onSearchChange("")} aria-label={t.clearSearch}><X size={14} /></button>}</label>
      <div className="sidebar-title"><ChevronDown size={14} /> <span>{t.documentation}</span><span className="sidebar-count">{graph.nodes.length}</span></div>
      <div className="tree-root"><Folder size={15} /><span title={graph.title}>{graph.title}</span></div>
      <nav className="topic-list" aria-label={t.documentTopics}>
        {visibleTopics.map((node) => <button key={node.id} className={`tree-item ${node.id === selectedId ? "active" : ""}`} onClick={() => onSelectTopic(node.id)}><FileText size={14} /><span>{node.label}</span></button>)}
        {!visibleTopics.length && <p className="list-empty">{t.noTopicsFound}</p>}
      </nav>
      <div className="sidebar-bottom"><span className="avatar">D</span><span>{t.yourSpace}<small>{result ? t.currentDocument : t.exampleDocument}</small></span></div>
    </aside>
  );
}
