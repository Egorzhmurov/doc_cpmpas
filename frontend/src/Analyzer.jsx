import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Check } from "lucide-react";
import AssistantPanel from "./components/AssistantPanel.jsx";
import AssistantDrawer from "./components/AssistantDrawer.jsx";
import Header from "./components/Header.jsx";
import KnowledgeMap from "./components/KnowledgeMap.jsx";
import Roadmap from "./components/Roadmap.jsx";
import Sidebar from "./components/Sidebar.jsx";
import UrlForm from "./components/UrlForm.jsx";
import Lesson from "./components/Lesson.jsx";
import { analyzeUrl, askTopic, isHttpUrl, synthesizeOstap } from "./services/api.js";
import { loadProgress, saveProgress } from "./services/progress.js";
import { createLocalSpeech, localSpeechSupported } from "./services/localSpeech.js";
import { createLocalTts, localTtsSupported } from "./services/localTts.js";
import { useAuth } from "./context/AuthContext.jsx";
import { locales, makeDemo } from "./lenguages/index.js";
import { useLanguage } from "./context/LanguageContext.jsx";
import useVideoMaterials from "./hooks/useVideoMaterials.js";

function Analyzer() {
  const location = useLocation();
  const auth = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const demo = useMemo(() => makeDemo(language), [language]);
  const [url, setUrl] = useState(() => isHttpUrl(location.state?.documentationUrl) ? location.state.documentationUrl : "");
  const [result, setResult] = useState(null);
  const [selectedId, setSelectedId] = useState("mcp");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [favorites, setFavorites] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [tab, setTab] = useState("progress");
  const [lessonTab, setLessonTab] = useState("text");
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [pendingVideoCompletion, setPendingVideoCompletion] = useState(null);
  const [progressBusy, setProgressBusy] = useState(false);
  const [progressReady, setProgressReady] = useState(false);
  const [progressError, setProgressError] = useState("");
  const [analytics, setAnalytics] = useState(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState("");
  const [localSpeechStatus, setLocalSpeechStatus] = useState("");
  const [personalSpeech, setPersonalSpeech] = useState(false);
  const [voiceSampleRecording, setVoiceSampleRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [localTtsStatus, setLocalTtsStatus] = useState("");
  const [speechProvider, setSpeechProvider] = useState("local");
  const [voices, setVoices] = useState([]);
  const localSpeechRef = useRef(null);
  const localTtsRef = useRef(null);
  const localSpeechSendRef = useRef(false);
  const utteranceRef = useRef(null);
  const speechTimerRef = useRef(null);
  const speechControllerRef = useRef(null);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const requestIdRef = useRef(0);
  const progressRequestIdRef = useRef(0);
  const lessonRef = useRef(null);
  const autoStartedRef = useRef(false);
  const graph = result?.graph || demo;
  const selected = graph.nodes.find((node) => node.id === selectedId) || null;
  const hasSpeech = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
  const selectedVoice = voices.find((voice) => voice.lang?.toLowerCase() === locales[language].toLowerCase())
    || voices.find((voice) => voice.lang?.toLowerCase().split("-")[0] === language);
  const progressOwner = auth?.loading ? null : auth?.user ? `user:${auth.user.id}` : "guest";
  const documentId = result?.graph.documentId;

  useEffect(() => {
    stopLocalSpeech();
    stopSpeech();
    try { setPersonalSpeech(localStorage.getItem(`doccompass.personalSpeech.${language}`) === "1"); }
    catch (error) { console.warn("Personal voice preference could not be read.", error); setPersonalSpeech(false); }
    setSpeaking(false);
    setSpeechProvider("local");
  }, [language]);

  useEffect(() => () => {
    localSpeechRef.current?.cancel();
    localSpeechRef.current = null;
    stopSpeech();
  }, []);

  useEffect(() => {
    const synthesis = window.speechSynthesis;
    if (!synthesis?.getVoices) return undefined;
    const updateVoices = () => setVoices(synthesis.getVoices());
    updateVoices();
    synthesis.addEventListener?.("voiceschanged", updateVoices);
    return () => synthesis.removeEventListener?.("voiceschanged", updateVoices);
  }, []);

  useEffect(() => {
    if (!documentId || !progressOwner) return undefined;
    refreshProgress(documentId);
    return () => { progressRequestIdRef.current += 1; };
  }, [documentId, progressOwner]);

  const {
    videoLanguage, videos, videoError, videoLoading, activeVideo, setActiveVideo,
    invalidateVideoRequest, clearVideoDisplay, clearVideoCache, changeVideoLanguage, loadVideos,
  } = useVideoMaterials({ language, documentId, selectedId, result, selected, graph });

  useEffect(() => {
    if (!pendingVideoCompletion) return;
    if (pendingVideoCompletion.documentId !== documentId) {
      setPendingVideoCompletion(null);
      return;
    }
    if (completed.includes(pendingVideoCompletion.topicId)) {
      setPendingVideoCompletion(null);
      return;
    }
    if (!progressReady || progressBusy || !progressOwner) return;
    const topicId = pendingVideoCompletion.topicId;
    setPendingVideoCompletion(null);
    setProgressValue(topicId, "completed", true, true);
  }, [pendingVideoCompletion, documentId, completed, progressReady, progressBusy, progressOwner]);

  useEffect(() => {
    if (location.state?.autoAnalyze && isHttpUrl(location.state.documentationUrl) && !autoStartedRef.current) {
      autoStartedRef.current = true;
      submitUrl({ preventDefault() {} });
    }
  }, []);

  function changeLanguage(event) {
    stopLocalSpeech();
    stopSpeech();
    setSpeaking(false);
    setLanguage(event.target.value);
  }

  function errorText(error) {
    return error ? `${t[error.code] || t.serverError}${error.detail ? `: ${error.detail}` : ""}` : "";
  }

  function changePersonalSpeech(enabled) {
    setPersonalSpeech(enabled);
    try { localStorage.setItem(`doccompass.personalSpeech.${language}`, enabled ? "1" : "0"); }
    catch (error) { console.warn("Personal voice preference could not be saved.", error); }
  }

  function chooseTopic(id) {
    requestIdRef.current += 1;
    invalidateVideoRequest();
    stopLocalSpeech();
    stopSpeech();
    setAsking(false);
    setSpeaking(false);
    setSelectedId(id);
    setAnswer("");
    setAskError("");
    setQuestion("");
    clearVideoDisplay();
    if (id) setLessonTab("text");
  }

  function selectTopic(id) {
    if (id !== selectedId) chooseTopic(id);
    else setLessonTab("text");
    if (window.innerWidth <= 850) {
      requestAnimationFrame(() => lessonRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
    }
  }

  function openTopicMaterials(id) {
    if (id !== selectedId) chooseTopic(id);
    else setLessonTab("text");
    requestAnimationFrame(() => lessonRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  }

  async function submitUrl(event, source = url) {
    event.preventDefault();
    const input = source.trim();
    if (!isHttpUrl(input)) {
      setError({ code: "invalidUrl" });
      return;
    }
    setError("");
    setUrl(input);
    setLoading(true);
    progressRequestIdRef.current += 1;
    setProgressReady(false);
    setProgressBusy(false);
    setProgressError("");
    setAnalytics(null);
    setPendingVideoCompletion(null);
    clearVideoCache();
    chooseTopic(null);
    setResult(null);
    setFavorites([]);
    setCompleted([]);
    try {
      const nextGraph = await analyzeUrl(input, language);
      if (!nextGraph.documentId) throw Object.assign(new Error("Missing document context"), { code: "invalidResponse" });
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

  function applyProgress(data) {
    setCompleted(data.completed);
    setFavorites(data.favorites);
    setAnalytics(data.analytics);
  }

  async function refreshProgress(id) {
    const requestId = ++progressRequestIdRef.current;
    setProgressReady(false);
    setProgressBusy(true);
    setProgressError("");
    setCompleted([]);
    setFavorites([]);
    setAnalytics(null);
    try {
      const data = await loadProgress(id);
      if (requestId === progressRequestIdRef.current) {
        applyProgress(data);
        setProgressReady(true);
      }
    } catch (requestError) {
      if (requestId === progressRequestIdRef.current) setProgressError({ code: requestError.code || "progressUnavailable" });
    } finally {
      if (requestId === progressRequestIdRef.current) setProgressBusy(false);
    }
  }

  async function toggleProgress(id, field) {
    if (!result) {
      toggleItem(field === "completed" ? setCompleted : setFavorites, id);
      return;
    }
    const value = !(field === "completed" ? completed : favorites).includes(id);
    await setProgressValue(id, field, value);
  }

  async function setProgressValue(id, field, value, fromVideo = false) {
    if (!result || !progressReady || progressBusy) return;
    const requestId = ++progressRequestIdRef.current;
    setProgressBusy(true);
    setProgressError("");
    try {
      const data = await saveProgress(documentId, id, field, value);
      if (requestId === progressRequestIdRef.current) applyProgress(data);
    } catch (requestError) {
      if (requestId === progressRequestIdRef.current) {
        setProgressError({ code: requestError.code || "progressUnavailable" });
        if (fromVideo) setPendingVideoCompletion({ documentId, topicId: id });
        if (fromVideo || requestError.code === "documentExpired") setProgressReady(false);
      }
    } finally {
      if (requestId === progressRequestIdRef.current) setProgressBusy(false);
    }
  }

  function stopLocalSpeech() {
    localSpeechRef.current?.cancel();
    localSpeechRef.current = null;
    localSpeechSendRef.current = false;
    setLocalSpeechStatus("");
  }

  function toggleLocalSpeech() {
    if (localSpeechStatus === "recording") {
      localSpeechSendRef.current = true;
      localSpeechRef.current?.finish();
      return;
    }
    if (localSpeechStatus) return;
    if (!localSpeechSupported()) {
      setAskError({ code: "localSpeechUnsupported" });
      return;
    }
    stopSpeech();
    setSpeaking(false);
    setAskError("");
    localSpeechSendRef.current = false;
    const session = createLocalSpeech({
      language,
      personal: personalSpeech,
      onStatus: (status) => { if (localSpeechRef.current === session) setLocalSpeechStatus(status); },
      onResult: (text) => {
        if (localSpeechRef.current !== session) return;
        const shouldSend = localSpeechSendRef.current;
        localSpeechRef.current = null;
        localSpeechSendRef.current = false;
        setLocalSpeechStatus("");
        const nextQuestion = [question.trim(), text.trim()].filter(Boolean).join(" ");
        setQuestion(nextQuestion);
        if (nextQuestion.length > 2000) setAskError({ code: "localSpeechTooLong" });
        else if (shouldSend) sendQuestion(nextQuestion);
        else setAskError({ code: "localSpeechLimit" });
      },
      onError: (code) => {
        if (localSpeechRef.current !== session) return;
        localSpeechRef.current = null;
        localSpeechSendRef.current = false;
        setLocalSpeechStatus("");
        setAskError({ code });
      },
    });
    localSpeechRef.current = session;
    session.start();
  }

  function closeAssistant() {
    stopLocalSpeech();
    stopSpeech();
    setSpeaking(false);
    setAssistantOpen(false);
    setLessonTab((current) => current === "assistant" ? "text" : current);
  }

  function submitQuestion(event) {
    event.preventDefault();
    if (localSpeechStatus) return;
    sendQuestion(question);
  }

  async function sendQuestion(text) {
    if (!result || !selected || !text.trim() || text.length > 2000 || asking) return;
    stopSpeech();
    setSpeaking(false);
    setAskError("");
    setAnswer("");
    setAsking(true);
    const requestId = ++requestIdRef.current;
    try {
      const response = await askTopic({ documentId: graph.documentId, topicId: selected.id, question: text.trim() });
      if (requestId === requestIdRef.current) setAnswer(response);
    } catch (requestError) {
      if (requestId === requestIdRef.current) setAskError({ code: requestError.code || "serverError", detail: requestError.detail || (requestError.code ? "" : requestError.message) });
    } finally {
      if (requestId === requestIdRef.current) setAsking(false);
    }
  }

  function videoEnded(played) {
    if (played.documentId !== documentId || played.topicId !== selectedId) return;
    setPendingVideoCompletion({ documentId: played.documentId, topicId: played.topicId });
  }

  function stopSpeech() {
    localTtsRef.current?.cancel();
    localTtsRef.current = null;
    setLocalTtsStatus("");
    speechControllerRef.current?.abort();
    speechControllerRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    utteranceRef.current = null;
    clearTimeout(speechTimerRef.current);
    speechTimerRef.current = null;
    window.speechSynthesis?.cancel();
  }

  function changeSpeechProvider(event) {
    stopSpeech();
    setSpeaking(false);
    setAskError("");
    setSpeechProvider(event.target.value);
  }

  async function toggleSpeech() {
    if (speaking) {
      stopSpeech();
      setSpeaking(false);
      return;
    }
    if (!answer) return;
    setAskError("");
    if (speechProvider === "local") {
      if (!localTtsSupported()) {
        setAskError({ code: "localTtsUnsupported" });
        return;
      }
      const session = createLocalTts({
        text: answer,
        language,
        onStatus: (status) => { if (localTtsRef.current === session) setLocalTtsStatus(status); },
        onEnd: () => {
          if (localTtsRef.current !== session) return;
          stopSpeech();
          setSpeaking(false);
        },
        onError: (code) => {
          if (localTtsRef.current !== session) return;
          stopSpeech();
          setSpeaking(false);
          setAskError({ code });
        },
      });
      localTtsRef.current = session;
      setSpeaking(true);
      session.start();
      return;
    }
    if (speechProvider === "ostap") {
      const controller = new AbortController();
      speechControllerRef.current = controller;
      setSpeaking(true);
      try {
        const audio = new Audio();
        audioRef.current = audio;
        const blob = await synthesizeOstap(answer, controller.signal);
        if (speechControllerRef.current !== controller) return;
        const objectUrl = URL.createObjectURL(blob);
        audioUrlRef.current = objectUrl;
        audio.src = objectUrl;
        audio.onended = () => {
          if (speechControllerRef.current !== controller) return;
          stopSpeech();
          setSpeaking(false);
        };
        audio.onerror = () => {
          if (speechControllerRef.current !== controller) return;
          stopSpeech();
          setSpeaking(false);
          setAskError({ code: "ostapError" });
        };
        await audio.play();
      } catch (error) {
        if (speechControllerRef.current !== controller) return;
        stopSpeech();
        setSpeaking(false);
        setAskError({ code: typeof error.code === "string" ? error.code : "ostapError" });
      }
      return;
    }
    if (!hasSpeech) return;
    const utterance = new window.SpeechSynthesisUtterance(answer);
    utterance.lang = locales[language];
    if (selectedVoice) utterance.voice = selectedVoice;
    utteranceRef.current = utterance;
    utterance.onstart = () => {
      if (utteranceRef.current !== utterance) return;
      clearTimeout(speechTimerRef.current);
      speechTimerRef.current = null;
    };
    utterance.onend = () => {
      if (utteranceRef.current !== utterance) return;
      stopSpeech();
      setSpeaking(false);
    };
    utterance.onerror = () => {
      if (utteranceRef.current !== utterance) return;
      stopSpeech();
      setSpeaking(false);
      setAskError({ code: "speechError" });
    };
    setSpeaking(true);
    speechTimerRef.current = setTimeout(() => {
      if (utteranceRef.current !== utterance) return;
      stopSpeech();
      setSpeaking(false);
      setAskError({ code: "speechStalled" });
    }, 5000);
    try {
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(utterance);
    } catch {
      stopSpeech();
      setSpeaking(false);
      setAskError({ code: "speechError" });
    }
  }

  return (
    <div className="app-shell">
      <Header t={t} result={result} language={language} onLanguageChange={changeLanguage} />
      <div className="workspace">
        <Sidebar t={t} graph={graph} result={result} search={search} onSearchChange={setSearch} selectedId={selectedId} onSelectTopic={selectTopic} />
        <main className="main">
          <UrlForm t={t} url={url} onUrlChange={setUrl} loading={loading} error={errorText(error)} onSubmit={submitUrl} />
          <div className="learning-layout">
            <div>
              <Roadmap t={t} graph={graph} result={result} selected={selected} selectedId={selectedId} completed={completed} favorites={favorites} tab={tab} onTabChange={setTab} onSelectTopic={selectTopic} onOpenMaterials={openTopicMaterials} onToggleFavorite={(id) => toggleProgress(id, "favorite")} progressDisabled={Boolean(result && (!progressReady || progressBusy || !progressOwner))} progressNote={result ? (auth?.user ? t.progressAccount : t.progressGuest) : t.progressNote} />
              {result && <section className="progress-analytics" aria-label={t.analyticsTitle}>
                <h3>{t.analyticsTitle}</h3>
                {progressBusy && <p role="status">{t.progressSaving}</p>}
                {progressError && <><p role="alert" className="ask-error">{errorText(progressError)}</p>{progressError.code === "documentExpired" ? <button type="button" className="analyze-button" onClick={(event) => submitUrl(event, result.source)}>{t.reanalyzeDocument}</button> : <button type="button" className="analyze-button" onClick={() => refreshProgress(documentId)}>{t.progressRetry}</button>}</>}
                {analytics && <p>{t.analyticsDocuments}: <strong>{analytics.documents}</strong> · {t.analyticsCompleted}: <strong>{analytics.completed}/{analytics.total}</strong> ({analytics.total ? Math.round(100 * analytics.completed / analytics.total) : 0}%)</p>}
              </section>}
            </div>
            <Lesson t={t} lessonRef={lessonRef} selected={selected} completed={completed} result={result} progressReady={progressReady} progressBusy={progressBusy} progressOwner={progressOwner} lessonTab={lessonTab} onLessonTabChange={setLessonTab} onOpenAssistant={() => setAssistantOpen(true)} onToggleProgress={toggleProgress} graph={graph} language={language} videoLanguage={videoLanguage} onVideoLanguageChange={changeVideoLanguage} onSearchVideos={() => loadVideos(true)} videoLoading={videoLoading} videoError={videoError} errorText={errorText} onReanalyze={(event) => submitUrl(event, result.source)} videos={videos} activeVideo={activeVideo} onPlayVideo={(video) => setActiveVideo({ video, topicId: selected.id, documentId })} onCloseVideo={() => setActiveVideo(null)} onVideoEnded={videoEnded} />
          </div>
          {assistantOpen && <AssistantDrawer title={t.askAssistant} closeLabel={t.closeAssistant} onClose={closeAssistant}>
            {selected && <button type="button" className="assistant-progress"
              disabled={Boolean(result && (!progressReady || progressBusy || !progressOwner))}
              onClick={() => toggleProgress(selected.id, "completed")} aria-pressed={completed.includes(selected.id)}>
              <span className={`check-button ${completed.includes(selected.id) ? "checked" : ""}`} aria-hidden="true">{completed.includes(selected.id) && <Check size={12} />}</span>
              {completed.includes(selected.id) ? t.completedUndo : t.markStudied}
            </button>}
            <AssistantPanel t={t} language={language} personalSpeech={personalSpeech} onPersonalSpeechChange={changePersonalSpeech} voiceSampleRecording={voiceSampleRecording} onVoiceSampleRecordingChange={setVoiceSampleRecording} result={result} selected={selected} answer={answer} error={errorText(askError)} asking={asking} question={question} onQuestionChange={setQuestion} onSubmit={submitQuestion} localSpeechStatus={localSpeechStatus} localSpeechSupported={localSpeechSupported()} onToggleLocalSpeech={toggleLocalSpeech} onCancelLocalSpeech={stopLocalSpeech} speaking={speaking} localTtsStatus={localTtsStatus} onToggleSpeech={toggleSpeech} hasSpeech={speechProvider === "local" ? localTtsSupported() : speechProvider === "ostap" || hasSpeech} speechProvider={speechProvider} onSpeechProviderChange={changeSpeechProvider} voiceWarning={speechProvider === "local" ? localTtsSupported() ? t.localTtsDisclosure : t.localTtsUnsupported : speechProvider === "ostap" ? t.ostapDisclosure : !hasSpeech ? t.speechUnsupported : !voices.length ? t.speechVoicesUnknown : !selectedVoice ? t.speechVoiceMissing : ""} />
          </AssistantDrawer>}
          <details className="graph-details"><summary>{t.showMap}</summary><KnowledgeMap t={t} graph={graph} result={result} selectedId={selectedId} onSelectTopic={selectTopic} /></details>
        </main>
      </div>
    </div>
  );
}

export default Analyzer;
