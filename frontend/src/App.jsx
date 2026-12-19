import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight, Atom, Bookmark, Check, ChevronDown, CircleHelp,
  FileText, Folder, Headphones, LoaderCircle, Mic, MicOff, Pause, Play,
  Search, Send, Sparkles, Volume2, X,
} from "lucide-react";
import { Background, Controls, Handle, Position, ReactFlow, useReactFlow } from "@xyflow/react";
import { analyzeUrl, askTopic, isHttpUrl } from "./api.js";
import { layoutGraph, sourceLink } from "./graph.js";
import { languageKey, locales, makeDemo, messages, resolveLanguage } from "./i18n.js";

function TopicNode({ data }) {
  return (
    <div className={`topic-node ${data.selected ? "selected" : ""} ${data.central ? "central" : ""}`}>
      <Handle type="target" position={Position.Top} />
      <span className="node-dot" />
      <span className="node-label">{data.label}</span>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = { topic: TopicNode };

function FitOnResize({ container }) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    let timer;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => fitView({ padding: 0.3 }), 80);
    });
    if (container.current) observer.observe(container.current);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [container, fitView]);
  return null;
}

function App() {
  const [language, setLanguage] = useState(() => {
    let saved;
    try {
      saved = localStorage.getItem(languageKey);
    } catch (error) {
      console.warn("Language preference could not be read.", error);
    }
    return resolveLanguage(saved, navigator.language);
  });
  const t = messages[language];
  const demo = useMemo(() => makeDemo(language), [language]);
  const [url, setUrl] = useState("");
  const [result, setResult] = useState(null);
  const [selectedId, setSelectedId] = useState("mcp");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [favorites, setFavorites] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [tab, setTab] = useState("progress");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState("");
  const [recording, setRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const recognitionRef = useRef(null);
  const requestIdRef = useRef(0);
  const graphContainerRef = useRef(null);
  const graph = result?.graph || demo;
  const selected = graph.nodes.find((node) => node.id === selectedId) || null;
  const flow = useMemo(() => layoutGraph(graph, selectedId), [graph, selectedId]);
  const visibleTopics = graph.nodes.filter((node) => node.label.toLowerCase().includes(search.toLowerCase()));
  const roadmapTopics = tab === "favorites" ? graph.nodes.filter((node) => favorites.includes(node.id)) : graph.nodes;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const hasSpeech = "speechSynthesis" in window;

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(languageKey, language);
    } catch (error) {
      console.warn("Language preference could not be saved.", error);
    }
  }, [language]);

  useEffect(() => () => {
    recognitionRef.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  function changeLanguage(event) {
    recognitionRef.current?.abort();
    window.speechSynthesis?.cancel();
    setRecording(false);
    setSpeaking(false);
    setLanguage(event.target.value);
  }

  function errorText(error) {
    return error ? `${t[error.code] || t.serverError}${error.detail ? `: ${error.detail}` : ""}` : "";
  }

  function chooseTopic(id) {
    requestIdRef.current += 1;
    recognitionRef.current?.abort();
    window.speechSynthesis?.cancel();
    setAsking(false);
    setSpeaking(false);
    setSelectedId(id);
    setAnswer("");
    setAskError("");
    setQuestion("");
  }

  async function submitUrl(event) {
    event.preventDefault();
    const input = url.trim();
    if (!isHttpUrl(input)) {
      setError({ code: "invalidUrl" });
      return;
    }
    setError("");
    setLoading(true);
    try {
      const nextGraph = await analyzeUrl(input);
      setResult({ graph: nextGraph, source: input });
      setFavorites([]);
      setCompleted([]);
      setSearch("");
      chooseTopic(nextGraph.nodes[0]?.id || null);
    } catch (requestError) {
      setError({ code: requestError.code || "serverError", detail: requestError.detail || (requestError.code ? "" : requestError.message) });
    } finally {
      setLoading(false);
    }
  }

  function toggleItem(setter, id) {
    setter((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]);
  }

  function toggleRecording() {
    if (recording) {
      recognitionRef.current?.stop();
      return;
    }
    if (!SpeechRecognition) {
      setAskError({ code: "voiceUnavailable" });
      return;
    }
    setAskError("");
    const recognition = new SpeechRecognition();
    recognition.lang = locales[language];
    recognition.interimResults = false;
    recognition.onresult = (event) => setQuestion(event.results[0][0].transcript);
    recognition.onerror = (event) => {
      if (event.error !== "aborted") setAskError({ code: "recognitionError", detail: event.error });
    };
    recognition.onend = () => { setRecording(false); recognitionRef.current = null; };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setRecording(true);
    } catch {
      recognitionRef.current = null;
      setAskError({ code: "microphoneError" });
    }
  }

  async function submitQuestion(event) {
    event.preventDefault();
    if (!result || !selected || !question.trim() || asking) return;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    setAskError("");
    setAnswer("");
    setAsking(true);
    const requestId = ++requestIdRef.current;
    try {
      const text = await askTopic({ title: graph.title, topic: selected.label, summary: selected.summary, question: question.trim() });
      if (requestId === requestIdRef.current) setAnswer(text);
    } catch (requestError) {
      if (requestId === requestIdRef.current) setAskError({ code: requestError.code || "serverError", detail: requestError.detail || (requestError.code ? "" : requestError.message) });
    } finally {
      if (requestId === requestIdRef.current) setAsking(false);
    }
  }

  function toggleSpeech() {
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    if (!answer || !hasSpeech) return;
    const utterance = new SpeechSynthesisUtterance(answer);
    utterance.lang = locales[language];
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => { setSpeaking(false); setAskError({ code: "speechError" }); };
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/"><Atom size={28} /><strong>DocCompass</strong><span /> <span className="brand-caption">{t.compass}</span></a>
        <div className="top-actions">
          <span className="top-status"><span /> {result ? t.loaded : t.demo}</span>
          <select className="language-select" value={language} onChange={changeLanguage} aria-label={t.language} title={t.language}>
            <option value="ru">Русский</option><option value="uk">Українська</option><option value="en">English</option>
          </select>
          <span className="profile"><span className="avatar">D</span> <span>{t.workspace}</span></span>
        </div>
      </header>
      <div className="workspace">
        <aside className="sidebar">
          <label className="search-field"><Search size={15} /><input placeholder={t.search} value={search} onChange={(event) => setSearch(event.target.value)} aria-label={t.search} />{search && <button onClick={() => setSearch("")} aria-label={t.clearSearch}><X size={14} /></button>}</label>
          <div className="sidebar-title"><ChevronDown size={14} /> <span>{t.documentation}</span><span className="sidebar-count">{graph.nodes.length}</span></div>
          <div className="tree-root"><Folder size={15} /><span title={graph.title}>{graph.title}</span></div>
          <nav className="topic-list" aria-label={t.documentTopics}>
            {visibleTopics.map((node) => <button key={node.id} className={`tree-item ${node.id === selectedId ? "active" : ""}`} onClick={() => chooseTopic(node.id)}><FileText size={14} /><span>{node.label}</span></button>)}
            {!visibleTopics.length && <p className="list-empty">{t.noTopicsFound}</p>}
          </nav>
          <div className="sidebar-bottom"><span className="avatar">D</span><span>{t.yourSpace}<small>{result ? t.currentDocument : t.exampleDocument}</small></span></div>
        </aside>

        <main className="main">
          <form className="url-bar" onSubmit={submitUrl}>
            <label className="url-field"><Search size={16} /><input type="url" required placeholder={t.urlPlaceholder} value={url} onChange={(event) => setUrl(event.target.value)} disabled={loading} aria-label={t.urlLabel} /></label>
            <button type="submit" className="analyze-button" disabled={loading} aria-label={loading ? t.analyzing : t.analyze}>{loading ? <LoaderCircle className="spin" size={15} /> : <Sparkles size={15} />}<span>{loading ? t.analyzing : t.analyze}</span></button>
          </form>
          {error && <div role="alert" className="notice error">{errorText(error)}</div>}
          {loading && <div role="status" className="notice">{t.analyzingNotice}</div>}
          <div className="main-content">
            <div className="graph-column">
              <div className="graph-card" ref={graphContainerRef}>
                <div className="graph-tag"><span className="pulse-dot" /> {result ? graph.title : t.exampleMap} <span className="tag-count">{graph.nodes.length} {t.topics}</span></div>
                {graph.nodes.length ? <ReactFlow key={result?.source || "demo"} nodes={flow.nodes} edges={flow.edges} nodeTypes={nodeTypes} onNodeClick={(_, node) => chooseTopic(node.id)} nodesDraggable={false} nodesConnectable={false} fitView fitViewOptions={{ padding: 0.35 }} minZoom={0.12} maxZoom={1.8} proOptions={{ hideAttribution: true }} aria-label={t.graphLabel} ariaLabelConfig={{ "controls.ariaLabel": t.controls, "controls.zoomIn.ariaLabel": t.zoomIn, "controls.zoomOut.ariaLabel": t.zoomOut, "controls.fitView.ariaLabel": t.fitView, "node.a11yDescription.default": t.nodeDescription, "node.a11yDescription.keyboardDisabled": t.nodeDescription, "edge.a11yDescription.default": t.edgeDescription }}>
                  <Background color="#18313a" gap={36} size={1} />
                  <Controls showInteractive={false} position="top-left" />
                  <FitOnResize container={graphContainerRef} />
                </ReactFlow> : <div className="empty-map">{t.noGraph}</div>}
                <div className="graph-bottom"><span>{graph.edges.length} {t.connections}</span><span>{t.zoomHint}</span></div>
              </div>

              <section className="assistant-panel">
                <div className="assistant-header"><span className="assistant-symbol"><Headphones size={17} /></span><div><strong>{t.context}: {selected?.label || t.noTopic}</strong><small>{result ? t.contextHint : t.loadFirst}</small></div><CircleHelp size={15} className="help-icon" /></div>
                {selected && <p className="topic-summary">{selected.summary || t.noSummary}</p>}
                {answer && <div className="answer-block"><Atom size={22} /><div><strong>{t.assistantAnswer}</strong><p>{answer}</p><small>{t.answerNote}</small></div></div>}
                {askError && <p role="alert" className="ask-error">{errorText(askError)}</p>}
                {asking && <p role="status" className="topic-summary">{t.thinking}</p>}
                <form className="question-form" onSubmit={submitQuestion}>
                  <button type="button" className={`mic-button ${recording ? "recording" : ""}`} onClick={toggleRecording} disabled={!result || !selected || asking || !SpeechRecognition} aria-label={recording ? t.stopRecording : t.dictate} title={SpeechRecognition ? t.dictate : t.recognitionUnsupported}>{recording ? <MicOff size={19} /> : <Mic size={19} />}</button>
                  <input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder={recording ? t.listening : t.questionPlaceholder} disabled={!result || !selected || asking} maxLength={2000} aria-label={t.questionLabel} />
                  <button type="submit" className="send-button" disabled={!result || !selected || !question.trim() || asking} aria-label={t.sendQuestion}>{asking ? <LoaderCircle size={18} className="spin" /> : <Send size={18} />}</button>
                </form>
                <div className="assistant-footer"><span>{recording ? t.listeningQuestion : !SpeechRecognition ? t.voiceUnavailable : t.voiceHint}</span><button type="button" onClick={toggleSpeech} disabled={!answer || !hasSpeech}>{speaking ? <Pause size={14} /> : <Play size={14} />} {speaking ? t.stop : t.speak} <Volume2 size={14} /></button></div>
              </section>
            </div>

            <aside className="roadmap">
              <div className="roadmap-header"><div><h2>{t.roadmap} <CircleHelp size={14} /></h2><p>{t.documentTopics}</p></div><span className="roadmap-badge">{completed.length}/{graph.nodes.length}</span></div>
              <div className="tabs"><button className={tab === "progress" ? "active" : ""} onClick={() => setTab("progress")}>{t.learning}</button><button className={tab === "favorites" ? "active" : ""} onClick={() => setTab("favorites")}>{t.favorites}</button></div>
              <p className="roadmap-description">{t.roadmapDescription}</p>
              <div className="roadmap-list">{roadmapTopics.map((node, index) => <div className={`roadmap-item ${node.id === selectedId ? "selected" : ""}`} key={node.id}>
                <button className={`check-button ${completed.includes(node.id) ? "checked" : ""}`} onClick={() => toggleItem(setCompleted, node.id)} aria-label={`${completed.includes(node.id) ? t.unmark : t.markStudied}: ${node.label}`}>{completed.includes(node.id) && <Check size={12} />}</button>
                <button className="roadmap-topic" onClick={() => chooseTopic(node.id)}><strong>{tab === "progress" ? `${index + 1}. ` : ""}{node.label}</strong><small>{node.summary || t.topic}</small></button>
                <button className={`favorite-button ${favorites.includes(node.id) ? "saved" : ""}`} onClick={() => toggleItem(setFavorites, node.id)} aria-label={`${favorites.includes(node.id) ? t.removeFavorite : t.addFavorite}: ${node.label}`}><Bookmark size={14} /></button>
              </div>)}{!roadmapTopics.length && <p className="list-empty">{t.noTopics}</p>}</div>
              {result && selected?.anchor && <a className="source-link" href={sourceLink(result.source, selected.anchor)} target="_blank" rel="noreferrer">{t.openSource} <ArrowUpRight size={14} /></a>}
              <p className="roadmap-footer">{t.progressNote}</p>
            </aside>
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
