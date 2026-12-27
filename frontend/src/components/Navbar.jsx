import { Compass, Menu, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useLanguage } from "../context/LanguageContext.jsx";

export default function Navbar() {
  const { user, logout } = useAuth();
  const { language, setLanguage, t, site } = useLanguage();
  const [open, setOpen] = useState(false);
  return <header className="site-header">
    <div className="site-nav">
      <Link to="/" className="site-brand" onClick={() => setOpen(false)}><Compass size={23} /> Doc Compass</Link>
      <select className="language-select" value={language} onChange={(event) => setLanguage(event.target.value)} aria-label={t.language} title={t.language}>
        <option value="uk">Українська</option><option value="en">English</option>
      </select>
      <button className="nav-toggle" aria-label={site.toggleNavigation} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
      <nav className={`nav-links ${open ? "nav-open" : ""}`} onClick={() => setOpen(false)}>
        <NavLink to="/" end>{site.explore}</NavLink>
        <NavLink to="/analyzer">{site.analyzer}</NavLink>
        {user ? <><NavLink to="/dashboard">{site.dashboard}</NavLink><span className="nav-user">{user.username}</span><button className="button secondary" onClick={logout}>{site.logOut}</button></> : <><NavLink to="/login">{site.logIn}</NavLink><Link className="button primary" to="/register">{site.getStarted}</Link></>}
      </nav>
    </div>
  </header>;
}
