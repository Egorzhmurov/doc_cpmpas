import { Atom, CircleHelp, Headphones, LoaderCircle, Mic, MicOff, Pause, Play, Send, Volume2 } from "lucide-react";

export default function AssistantPanel({
  t, result, selected, answer, error, asking, question, onQuestionChange,
  onSubmit, recording, onToggleRecording, recognitionAvailable, speaking,
  onToggleSpeech, hasSpeech,
}) {
  return (
    <section className="assistant-panel">
      <div className="assistant-header"><span className="assistant-symbol"><Headphones size={17} /></span><div><strong>{t.context}: {selected?.label || t.noTopic}</strong><small>{result ? t.contextHint : t.loadFirst}</small></div><CircleHelp size={15} className="help-icon" /></div>
      {selected && <p className="topic-summary">{selected.summary || t.noSummary}</p>}
      {answer && <div className="answer-block"><Atom size={22} /><div><strong>{t.assistantAnswer}</strong><p>{answer}</p><small>{t.answerNote}</small></div></div>}
      {error && <p role="alert" className="ask-error">{error}</p>}
      {asking && <p role="status" className="topic-summary">{t.thinking}</p>}
      <form className="question-form" onSubmit={onSubmit}>
        <button type="button" className={`mic-button ${recording ? "recording" : ""}`} onClick={onToggleRecording} disabled={!result || !selected || asking || !recognitionAvailable} aria-label={recording ? t.stopRecording : t.dictate} title={recognitionAvailable ? t.dictate : t.recognitionUnsupported}>{recording ? <MicOff size={19} /> : <Mic size={19} />}</button>
        <input value={question} onChange={(event) => onQuestionChange(event.target.value)} placeholder={recording ? t.listening : t.questionPlaceholder} disabled={!result || !selected || asking} maxLength={2000} aria-label={t.questionLabel} />
        <button type="submit" className="send-button" disabled={!result || !selected || !question.trim() || asking} aria-label={t.sendQuestion}>{asking ? <LoaderCircle size={18} className="spin" /> : <Send size={18} />}</button>
      </form>
      <div className="assistant-footer"><span>{recording ? t.listeningQuestion : !recognitionAvailable ? t.voiceUnavailable : t.voiceHint}</span><button type="button" onClick={onToggleSpeech} disabled={!answer || !hasSpeech}>{speaking ? <Pause size={14} /> : <Play size={14} />} {speaking ? t.stop : t.speak} <Volume2 size={14} /></button></div>
    </section>
  );
}
