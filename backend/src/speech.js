export class SpeechError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export async function synthesizeOstap(text, { key, region, signal } = {}, fetcher = fetch) {
  if (typeof text !== "string" || !text.trim() || text.length > 10000 ||
      /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(text)) {
    throw new SpeechError("SPEECH_INVALID_TEXT", 400);
  }
  if (!key?.trim() || !region?.trim()) throw new SpeechError("SPEECH_NOT_CONFIGURED", 503);
  const cleanRegion = region.trim().toLowerCase();
  if (!/^[a-z0-9]{2,30}$/.test(cleanRegion)) throw new SpeechError("SPEECH_NOT_CONFIGURED", 503);
  const escaped = text.replace(/[<>&"']/g, (char) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
  })[char]);
  const ssml = `<speak version="1.0" xml:lang="uk-UA"><voice name="uk-UA-OstapNeural">${escaped}</voice></speak>`;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 30000);
  try {
    let response;
    try {
      response = await fetcher(`https://${cleanRegion}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": key.trim(),
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
          "User-Agent": "DocCompass",
        },
        body: ssml,
        redirect: "error",
        signal: controller.signal,
      });
    } catch {
      throw new SpeechError("SPEECH_UNAVAILABLE", 502);
    }
    if (!response.ok || !response.headers.get("content-type")?.toLowerCase().startsWith("audio/") || !response.body) {
      await response.body?.cancel();
      if ([401, 403].includes(response.status)) throw new SpeechError("SPEECH_AUTH_ERROR", 502);
      if (response.status === 429) throw new SpeechError("SPEECH_QUOTA", 503);
      throw new SpeechError("SPEECH_UNAVAILABLE", 502);
    }
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 8 * 1024 * 1024) throw new Error("Audio response too large");
        chunks.push(chunk);
      }
    } catch {
      throw new SpeechError("SPEECH_UNAVAILABLE", 502);
    }
    if (!size) throw new SpeechError("SPEECH_UNAVAILABLE", 502);
    return Buffer.concat(chunks);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
