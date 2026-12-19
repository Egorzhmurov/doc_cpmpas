import { useEffect, useMemo, useRef, useState } from "react";
import AssistantPanel from "./components/AssistantPanel.jsx";
import Header from "./components/Header.jsx";
import KnowledgeMap from "./components/KnowledgeMap.jsx";
import Roadmap from "./components/Roadmap.jsx";
import Sidebar from "./components/Sidebar.jsx";
import UrlForm from "./components/UrlForm.jsx";
import { analyzeUrl, askTopic, isHttpUrl } from "./services/api.js";
import { languageKey, locales, makeDemo, messages, resolveLanguage } from "./lenguages/index.js";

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
  const graph = result?.graph || demo;
  const selected = graph.nodes.find((node) => node.id === selectedId) || null;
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
      <Header t={t} result={result} language={language} onLanguageChange={changeLanguage} />
      <div className="workspace">
        <Sidebar t={t} graph={graph} result={result} search={search} onSearchChange={setSearch} selectedId={selectedId} onSelectTopic={chooseTopic} />
        <main className="main">
          <UrlForm t={t} url={url} onUrlChange={setUrl} loading={loading} error={errorText(error)} onSubmit={submitUrl} />
          <div className="main-content">
            <div className="graph-column">
              <KnowledgeMap t={t} graph={graph} result={result} selectedId={selectedId} onSelectTopic={chooseTopic} />
              <AssistantPanel t={t} result={result} selected={selected} answer={answer} error={errorText(askError)} asking={asking} question={question} onQuestionChange={setQuestion} onSubmit={submitQuestion} recording={recording} onToggleRecording={toggleRecording} recognitionAvailable={Boolean(SpeechRecognition)} speaking={speaking} onToggleSpeech={toggleSpeech} hasSpeech={hasSpeech} />
            </div>
            <Roadmap t={t} graph={graph} result={result} selected={selected} selectedId={selectedId} completed={completed} favorites={favorites} tab={tab} onTabChange={setTab} onSelectTopic={chooseTopic} onToggleCompleted={(id) => toggleItem(setCompleted, id)} onToggleFavorite={(id) => toggleItem(setFavorites, id)} />
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
