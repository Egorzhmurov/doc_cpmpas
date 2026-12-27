import { Check, Mic } from "lucide-react";
import { locales } from "../lenguages/index.js";
import { sourceLink } from "../utils/graph.js";
import VideoMaterials from "./VideoMaterials.jsx";

export default function Lesson({
  t, lessonRef, selected, completed, result, progressReady, progressBusy, progressOwner,
  lessonTab, onLessonTabChange, onOpenAssistant, onToggleProgress, graph, language,
  videoLanguage, onVideoLanguageChange, onSearchVideos, videoLoading, videoError, errorText,
  onReanalyze, videos, activeVideo, onPlayVideo, onCloseVideo, onVideoEnded,
}) {
  return <section className="lesson" ref={lessonRef}>
    <div className="lesson-heading">
      {selected && <button type="button" className={`check-button ${completed.includes(selected.id) ? "checked" : ""}`}
        disabled={Boolean(result && (!progressReady || progressBusy || !progressOwner))}
        onClick={() => onToggleProgress(selected.id, "completed")}
        aria-pressed={completed.includes(selected.id)}
        aria-label={`${t.topic}: ${selected.label} — ${completed.includes(selected.id) ? t.unmark : t.markStudied}`}>{completed.includes(selected.id) && <Check size={12} />}</button>}
      <h2>{selected?.label || t.noTopic}</h2>
    </div>
    {result && <p className="lesson-source">{t.activeSource}: <a href={result.source}>{result.source}</a></p>}
    <div className="tabs lesson-tabs" role="tablist" aria-label={t.lessonTabs}>
      {[["text", t.simpleText], ["videos", t.videos], ["assistant", t.assistantTab]].map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={lessonTab === id} className={lessonTab === id ? "active" : ""} onClick={() => { onLessonTabChange(id); if (id === "assistant") onOpenAssistant(); }}>{label}</button>)}
    </div>
    <button type="button" className="assistant-open" onClick={onOpenAssistant} disabled={!result || !selected}><Mic size={17} /> {t.askAssistant}</button>
    {(lessonTab === "text" || lessonTab === "videos") && <div role="tabpanel" className="lesson-body">
      {lessonTab === "text" && <section className="reading-materials">
        <h3>{t.whatToRead}</h3>
        <p>{selected?.summary || t.noSummary}</p>
        <small>{result ? t.textDisclaimer : t.loadFirst}</small>
        {result && selected && <><p><a href={sourceLink(result.source, selected.anchor)}>{selected.anchor ? t.readSourceSection : t.readSourcePage}</a></p>
          <button type="button" className="analyze-button" onClick={() => onToggleProgress(selected.id, "completed")} disabled={!progressReady || progressBusy || !progressOwner}>{completed.includes(selected.id) ? t.completedUndo : t.completeAfterReading}</button></>}
        {!result && selected && <p><a href={`https://www.google.com/search?${new URLSearchParams({ q: `${graph.title} ${selected.label}` })}`} target="_blank" rel="noopener noreferrer">{t.searchArticles}</a>{" · "}<a href={`https://www.youtube.com/results?${new URLSearchParams({ search_query: `${graph.title} ${selected.label} ${language === "uk" ? "українською" : "tutorial"}` })}`} target="_blank" rel="noopener noreferrer">{t.searchOnYouTube}</a></p>}
      </section>}
      {result && selected && <VideoMaterials t={t} locale={locales[language]} result={result} selected={selected} videoLanguage={videoLanguage} onLanguageChange={onVideoLanguageChange} onSearch={onSearchVideos} videoLoading={videoLoading} videoError={videoError} errorText={errorText} onReanalyze={onReanalyze} videos={videos} activeVideo={activeVideo} onPlay={onPlayVideo} onClose={onCloseVideo} onEnded={onVideoEnded} />}
    </div>}
  </section>;
}
