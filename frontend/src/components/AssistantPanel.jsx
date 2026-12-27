import { Atom, CircleHelp, Headphones, LoaderCircle, Mic, Pause, Play, Send, Volume2 } from "lucide-react";
import VoiceTraining from "./VoiceTraining.jsx";

export default function AssistantPanel({
  t, result, selected, answer, error, asking, question, onQuestionChange,
  onSubmit, localSpeechStatus, localSpeechSupported, onToggleLocalSpeech, onCancelLocalSpeech, speaking,
  onToggleSpeech, hasSpeech, voiceWarning, speechProvider, onSpeechProviderChange, localTtsStatus,
  language, personalSpeech, onPersonalSpeechChange, voiceSampleRecording, onVoiceSampleRecordingChange,
}) {
  return (
    <section className="assistant-panel">
      <div className="assistant-header"><span className="assistant-symbol"><Headphones size={17} /></span><div><strong>{t.context}: {selected?.label || t.noTopic}</strong><small>{result ? t.contextHint : t.loadFirst}</small></div><CircleHelp size={15} className="help-icon" /></div>
      {selected && <p className="topic-summary">{selected.summary || t.noSummary}</p>}
      {answer && <div className="answer-block"><Atom size={22} /><div><strong>{t.assistantAnswer}</strong><p>{answer}</p><small>{t.answerNote}</small></div></div>}
      {error && <p role="alert" className="ask-error">{error}</p>}
      {asking && <p role="status" className="topic-summary">{t.thinking}</p>}
      <form className="question-form" onSubmit={onSubmit}>
        <button type="button" className={`mic-button ${localSpeechStatus === "recording" ? "recording" : ""}`} onClick={onToggleLocalSpeech} disabled={!result || !selected || asking || !localSpeechSupported || voiceSampleRecording || Boolean(localSpeechStatus && localSpeechStatus !== "recording")} aria-pressed={localSpeechStatus === "recording"} aria-label={localSpeechStatus === "recording" ? t.localSpeechFinish : t.dictate} title={!localSpeechSupported ? t.localSpeechUnsupported : localSpeechStatus === "recording" ? t.localSpeechFinish : t.dictate}><Mic size={19} /></button>
        <input value={question} onChange={(event) => onQuestionChange(event.target.value)} placeholder={localSpeechStatus === "recording" ? t.listening : t.questionPlaceholder} disabled={!result || !selected || asking || Boolean(localSpeechStatus)} maxLength={2000} aria-label={t.questionLabel} />
        <button type="submit" className="send-button" disabled={!result || !selected || !question.trim() || question.length > 2000 || asking || Boolean(localSpeechStatus)} aria-label={t.sendQuestion}>{asking ? <LoaderCircle size={18} className="spin" /> : <Send size={18} />}</button>
      </form>
      {localSpeechStatus && <p role="status" className={`topic-summary ${localSpeechStatus === "recording" ? "recording-status" : ""}`}>{t[`localSpeech${localSpeechStatus[0].toUpperCase()}${localSpeechStatus.slice(1)}`]}</p>}
      <div className="assistant-footer"><span>{localSpeechSupported ? t.voiceHint : t.localSpeechUnsupported}</span><button type="button" onClick={onToggleSpeech} disabled={!answer || !hasSpeech}>{speaking ? <Pause size={14} /> : <Play size={14} />} {speaking ? t.stop : t.speak} <Volume2 size={14} /></button></div>
      <div className="local-speech">
        {localSpeechStatus && <button type="button" onClick={onCancelLocalSpeech}>{t.localSpeechCancel}</button>}
        <span>{localSpeechSupported ? t.localSpeechDisclosure : t.localSpeechUnsupported}</span>
      </div>
      {localSpeechSupported && !localSpeechStatus && <VoiceTraining t={t} language={language} personal={personalSpeech} onPersonalChange={onPersonalSpeechChange} onRecordingChange={onVoiceSampleRecordingChange} />}
      {answer && <label className="speech-voice">{t.speechVoice} <select value={speechProvider} onChange={onSpeechProviderChange}><option value="local">{t.localTtsVoice}</option><option value="ostap">{t.ostapVoice}</option><option value="browser">{t.browserVoice}</option></select></label>}
      {localTtsStatus && <p role="status" className="topic-summary">{t[`localTts${localTtsStatus[0].toUpperCase()}${localTtsStatus.slice(1)}`]}</p>}
      {answer && voiceWarning && <p role="status" className="topic-summary">{voiceWarning}</p>}
    </section>
  );
}
