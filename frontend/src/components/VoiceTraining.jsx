import { useEffect, useRef, useState } from "react";
import { decodeVoiceRecording, encodeVoiceWav, voiceRequest } from "../services/voiceTraining.js";

export default function VoiceTraining({ t, language, personal, onPersonalChange, onRecordingChange }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [serviceUnavailable, setServiceUnavailable] = useState(false);
  const [text, setText] = useState("");
  const [audio, setAudio] = useState("");
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const timerRef = useRef(null);
  const generationRef = useRef(0);
  const trainingRef = useRef(false);

  function release() {
    clearTimeout(timerRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
  }

  useEffect(() => () => {
    generationRef.current += 1;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    release();
    onRecordingChange(false);
  }, []);

  useEffect(() => {
    generationRef.current += 1;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    release();
    setRecording(false);
    setBusy(false);
    setAudio("");
    setText("");
    onRecordingChange(false);
  }, [language]);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    let timer;
    async function refresh() {
      try {
        const next = await voiceRequest("/status");
        if (!active) return;
        setStatus(next);
        setServiceUnavailable(false);
        if (trainingRef.current && next.training.state !== "training") {
          trainingRef.current = false;
          if (next.training.state === "ready" && next.training.language === language && next.models[language]) onPersonalChange(true);
        }
      } catch {
        if (active) setServiceUnavailable(true);
      }
      if (active) timer = setTimeout(refresh, 2000);
    }
    refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [open, language, t.voiceServiceError]);

  async function start() {
    const generation = ++generationRef.current;
    setError("");
    setAudio("");
    setBusy(true);
    onRecordingChange(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== generationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      const chunks = [];
      let total = 0;
      recorder.ondataavailable = ({ data }) => {
        total += data.size;
        if (total <= 10 * 1024 * 1024) chunks.push(data);
      };
      recorder.onerror = () => {
        generationRef.current += 1;
        release();
        setRecording(false);
        setBusy(false);
        onRecordingChange(false);
        setError(t.localSpeechAudioError);
      };
      recorder.onstop = async () => {
        release();
        if (generation !== generationRef.current) return;
        setRecording(false);
        try {
          if (!total || total > 10 * 1024 * 1024) throw new Error("Invalid recording");
          const samples = await decodeVoiceRecording(new Blob(chunks, { type: recorder.mimeType }));
          if (samples.length < 16000 || samples.length > 480000) throw new Error("Invalid length");
          const energy = samples.reduce((sum, value) => sum + value * value, 0) / samples.length;
          if (!Number.isFinite(energy) || energy < 0.000001) throw new Error("Silent recording");
          if (generation === generationRef.current) setAudio(encodeVoiceWav(samples));
        } catch {
          if (generation === generationRef.current) setError(t.voiceSampleError);
        } finally {
          if (generation === generationRef.current) {
            setBusy(false);
            onRecordingChange(false);
          }
        }
      };
      recorder.start(1000);
      setRecording(true);
      timerRef.current = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 30000);
    } catch {
      if (generation !== generationRef.current) return;
      release();
      setBusy(false);
      onRecordingChange(false);
      setError(t.recognitionMicrophone);
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      await voiceRequest("/sample", { language, text: text.trim(), audio });
      setAudio("");
      setText("");
      setStatus(await voiceRequest("/status"));
    } catch {
      setError(t.voiceSaveError);
    } finally {
      setBusy(false);
    }
  }

  async function train() {
    setBusy(true);
    setError("");
    try {
      await voiceRequest("/train", { language });
      trainingRef.current = true;
      setStatus(await voiceRequest("/status"));
    } catch {
      setError(t.voiceTrainError);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(t.voiceDeleteConfirm)) return;
    setBusy(true);
    setError("");
    try {
      await voiceRequest("/delete", { language });
      onPersonalChange(false);
      setAudio("");
      setText("");
      setStatus(await voiceRequest("/status"));
    } catch {
      setError(t.voiceDeleteError);
    } finally {
      setBusy(false);
    }
  }

  async function cancelTraining() {
    setBusy(true);
    try {
      await voiceRequest("/cancel", { language });
    } catch {
      setError(t.voiceTrainError);
    } finally {
      setBusy(false);
    }
  }

  function toggleDetails(event) {
    const next = event.currentTarget.open;
    setOpen(next);
    if (!next) {
      generationRef.current += 1;
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      release();
      setRecording(false);
      setBusy(false);
      setAudio("");
      onRecordingChange(false);
    }
  }

  const training = status?.training?.state === "training";
  const hasModel = Boolean(status?.models?.[language]);
  return (
    <details className="voice-training" onToggle={toggleDetails}>
      <summary>{t.voiceTrainingTitle}</summary>
      <p>{t.voiceTrainingDisclosure}</p>
      {(error || serviceUnavailable) && <p role="alert" className="ask-error">{error || t.voiceServiceError}</p>}
      {status && <p>{t.voiceSamples}: {status.samples[language]} / 6</p>}
      <button type="button" disabled={(!status || serviceUnavailable) && !recording || (busy && !recording) || training} onClick={() => recording ? recorderRef.current?.stop() : start()}>{recording ? t.voiceStopSample : t.voiceRecordSample}</button>
      <label>{t.voiceTranscript}<textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={500} disabled={training} /></label>
      <button type="button" disabled={busy || training || !audio || !text.trim()} onClick={save}>{t.voiceSaveSample}</button>
      <button type="button" disabled={busy || training || !status || status.samples[language] < 6} onClick={train}>{t.voiceTrain}</button>
      {training && <><p role="status">{t.voiceTrainingProgress} {status.training.progress}%</p><button type="button" disabled={busy} onClick={cancelTraining}>{t.voiceCancelTraining}</button></>}
      {status?.training?.language === language && status.training.state === "no_improvement" && <p role="status">{t.voiceNoImprovement}</p>}
      {status?.training?.language === language && status.training.state === "error" && <p role="alert">{t.voiceTrainError} {status.training.message}</p>}
      {status?.training?.language === language && status.training.state === "ready" && <p role="status">{t.voiceTrainingReady}</p>}
      <label><input type="checkbox" checked={personal} disabled={!hasModel || training} onChange={(event) => onPersonalChange(event.target.checked)} /> {t.voiceUsePersonal}</label>
      <button type="button" disabled={busy || training || !status || !(status.samples[language] || hasModel)} onClick={remove}>{t.voiceDelete}</button>
    </details>
  );
}
