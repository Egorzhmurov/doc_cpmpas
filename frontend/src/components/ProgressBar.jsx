import { useLanguage } from "../context/LanguageContext.jsx";

export default function ProgressBar({ value = 0 }) {
  const { site } = useLanguage();
  const progress = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  return <div className="progress-wrap">
    <div className="progress-label"><span>{site.progress}</span><strong>{progress}%</strong></div>
    <div className="progress-track" role="progressbar" aria-label={site.roadmapProgress} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${progress}%` }} /></div>
  </div>;
}
