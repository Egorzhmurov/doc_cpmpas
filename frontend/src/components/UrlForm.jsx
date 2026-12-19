import { LoaderCircle, Search, Sparkles } from "lucide-react";

export default function UrlForm({ t, url, onUrlChange, loading, error, onSubmit }) {
  return (
    <>
      <form className="url-bar" onSubmit={onSubmit}>
        <label className="url-field"><Search size={16} /><input type="url" required placeholder={t.urlPlaceholder} value={url} onChange={(event) => onUrlChange(event.target.value)} disabled={loading} aria-label={t.urlLabel} /></label>
        <button type="submit" className="analyze-button" disabled={loading} aria-label={loading ? t.analyzing : t.analyze}>{loading ? <LoaderCircle className="spin" size={15} /> : <Sparkles size={15} />}<span>{loading ? t.analyzing : t.analyze}</span></button>
      </form>
      {error && <div role="alert" className="notice error">{error}</div>}
      {loading && <div role="status" className="notice">{t.analyzingNotice}</div>}
    </>
  );
}
