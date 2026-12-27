import { ArrowRight, Compass, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import client, { errorMessage } from "../api/client.js";
import RoadmapCard from "../components/RoadmapCard.jsx";
import { isHttpUrl } from "../services/api.js";
import { useLanguage } from "../context/LanguageContext.jsx";
import { progressHeaders } from "../services/progress.js";
import { useAuth } from "../context/AuthContext.jsx";

export default function Home() {
  const [search, setSearch] = useState("");
  const [docUrl, setDocUrl] = useState("");
  const { t, site } = useLanguage();
  const auth = useAuth();
  const navigate = useNavigate();
  const [category, setCategory] = useState("");
  const [roadmaps, setRoadmaps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const documentationUrl = isHttpUrl(search.trim()) ? search.trim() : "";

  useEffect(() => {
    if (documentationUrl || auth?.loading) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const { data } = await client.get("/roadmaps/public", { params: { search, category }, signal: controller.signal, headers: progressHeaders() });
        setRoadmaps(data);
      } catch (requestError) {
        if (!controller.signal.aborted) setError(errorMessage(requestError));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, category, documentationUrl, auth?.loading, auth?.user?.id]);

  return <main>
    <section className="hero"><div className="page hero-content"><div><div className="eyebrow"><Compass size={15} /> {site.heroEyebrow}</div><h1>{site.heroTitle}<br /><span>{site.heroHighlight}</span></h1><p>{site.heroDescription}</p>
      <form className="home-doc-form" onSubmit={(event) => { event.preventDefault(); if (isHttpUrl(docUrl.trim())) navigate("/analyzer", { state: { documentationUrl: docUrl.trim(), autoAnalyze: true } }); }}>
        <label><span className="sr-only">{t.urlLabel}</span><input type="url" required value={docUrl} onChange={(event) => setDocUrl(event.target.value)} placeholder={t.homeUrlPlaceholder} /></label>
        <button className="button primary" type="submit" disabled={!isHttpUrl(docUrl.trim())}>{t.homeBuild} <ArrowRight size={17} /></button>
      </form>
      <div className="hero-actions"><a className="button secondary" href="#explore">{site.exploreRoadmaps} <ArrowRight size={17} /></a><Link className="button secondary" to="/roadmaps/new">{site.createRoadmap}</Link><Link className="button secondary" to="/analyzer">{site.analyzeDocs}</Link></div></div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"></div><div className="orbit orbit-two"></div><Compass size={112} strokeWidth={0.8} /><span className="art-dot one"></span><span className="art-dot two"></span><span className="art-dot three"></span></div></div></section>
    <section className="page explore-section" id="explore"><div className="section-heading"><div><div className="eyebrow">{site.findDirection}</div><h2>{site.exploreRoadmaps}</h2><p>{site.discover}</p></div></div>
      <div className="filters"><label className="search-input"><Search size={18} /><span className="sr-only">{site.searchRoadmaps}</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={site.searchPlaceholder} /></label><label><span className="sr-only">{site.filterCategory}</span><input value={category} onChange={(event) => setCategory(event.target.value)} placeholder={site.filterCategory} /></label></div>
      {documentationUrl ? <div className="empty-state">{site.urlSearchHint} <Link className="text-link" to="/analyzer" state={{ documentationUrl, autoAnalyze: true }}>{site.openAnalyzer}</Link>.</div> : loading ? <p role="status">{site.loadingRoadmaps}</p> : error ? <p role="alert" className="error-box">{error}</p> : roadmaps.length ? <div className="card-grid">{roadmaps.map((roadmap) => <RoadmapCard key={roadmap.id} roadmap={roadmap} />)}</div> : <div className="empty-state">{site.noPublicRoadmaps}</div>}
    </section>
  </main>;
}
