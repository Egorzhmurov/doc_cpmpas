import { Atom } from "lucide-react";

export default function Header({ t, result, language, onLanguageChange }) {
  return (
    <header className="topbar">
      <a className="brand" href="/"><Atom size={28} /><strong>DocCompass</strong><span /> <span className="brand-caption">{t.compass}</span></a>
      <div className="top-actions">
        <span className="top-status"><span /> {result ? t.loaded : t.demo}</span>
        <select className="language-select" value={language} onChange={onLanguageChange} aria-label={t.language} title={t.language}>
          <option value="ru">Русский</option><option value="uk">Українська</option><option value="en">English</option>
        </select>
        <span className="profile"><span className="avatar">D</span> <span>{t.workspace}</span></span>
      </div>
    </header>
  );
}
