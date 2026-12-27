const CHUNK_LENGTH = 250;

export function localTtsSupported() {
  return Boolean(window.Worker && window.Audio && window.WebAssembly && URL.createObjectURL);
}

export function splitSpeechText(text) {
  const chunks = [];
  let remaining = text.trim();
  while (remaining.length > CHUNK_LENGTH) {
    const candidate = remaining.slice(0, CHUNK_LENGTH + 1);
    let splitAt = Math.max(candidate.lastIndexOf(". "), candidate.lastIndexOf("? "), candidate.lastIndexOf("! "), candidate.lastIndexOf("\n"));
    if (splitAt >= CHUNK_LENGTH / 2) splitAt += 1;
    else splitAt = candidate.lastIndexOf(" ");
    if (splitAt < 1) splitAt = CHUNK_LENGTH;
    // Avoid splitting a UTF-16 surrogate pair when a single word is very long.
    if (/[\uD800-\uDBFF]/.test(remaining[splitAt - 1])) splitAt -= 1;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export function createLocalTts({ text, language, onStatus, onEnd, onError }) {
  const chunks = splitSpeechText(text);
  let index = 0;
  let worker;
  let audio;
  let objectUrl;
  let canceled = false;

  function releaseAudio() {
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio = null;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }

  function cancel() {
    canceled = true;
    worker?.terminate();
    worker = null;
    releaseAudio();
  }

  function fail(code) {
    if (canceled) return;
    cancel();
    onError(code);
  }

  function next() {
    if (canceled) return;
    if (index >= chunks.length) {
      cancel();
      onEnd();
      return;
    }
    onStatus("preparing");
    worker.postMessage({ type: "synthesize", text: chunks[index++] });
  }

  function start() {
    if (!chunks.length) return fail("localTtsError");
    try {
      onStatus("loading");
      worker = new Worker(new URL("./localTts.worker.js", import.meta.url), { type: "module" });
      worker.onerror = () => fail("localTtsError");
      worker.onmessage = async ({ data }) => {
        if (canceled) return;
        if (data.type === "ready") next();
        else if (data.type === "error") fail("localTtsError");
        else if (data.type === "audio") {
          try {
            releaseAudio();
            objectUrl = URL.createObjectURL(data.audio);
            audio = new Audio(objectUrl);
            audio.onended = () => { releaseAudio(); next(); };
            audio.onerror = () => fail("localTtsPlaybackError");
            await audio.play();
            if (!canceled) onStatus("playing");
          } catch {
            fail("localTtsPlaybackError");
          }
        }
      };
      worker.postMessage({ type: "load", language });
    } catch {
      fail("localTtsError");
    }
  }

  return { start, cancel };
}
