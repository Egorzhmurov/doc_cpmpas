import { DocumentFetchError } from "../document-fetch.js";
import { getAnalysis, saveAnalysis } from "../analysis-cache.js";
import { VideoRateLimitError } from "../videos.js";
import { SpeechError } from "../speech.js";
import { analyzeDocument, answerTopic } from "../services/analyzer.js";
import { config } from "../config.js";

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password && url.href.length <= 2048;
  } catch {
    return false;
  }
}

function upstreamError(res, error) {
  if (error instanceof DocumentFetchError) return res.status(error.status).json({ error: error.message });
  if ([401, 403].includes(error.status)) return res.status(502).json({ error: "The LLM provider rejected its credentials or access." });
  if (error.status === 402) return res.status(502).json({ error: "The LLM provider reports a billing or balance problem." });
  if (error.status === 429) return res.status(503).json({ error: "The LLM provider is rate limiting requests. Try again later." });
  console.error("Document analysis or LLM request failed.");
  return res.status(502).json({ error: "The document analysis or LLM request failed. Please try again." });
}

export function registerAnalyzerRoutes(app, client) {
  app.post("/api/ask", async (req, res) => {
    let { title, topic, summary } = req.body || {};
    const { documentId, topicId, question } = req.body || {};
    let sourceText;
    let roadmap;
    if (documentId !== undefined) {
      const analysis = getAnalysis(documentId);
      if (!analysis) return res.status(410).json({ error: "Document context expired. Analyze the document again.", code: "DOCUMENT_EXPIRED" });
      const selected = analysis.graph.nodes.find((node) => node.id === topicId);
      if (!selected) return res.status(400).json({ error: "A valid document topic is required" });
      title = analysis.graph.title;
      topic = selected.label;
      summary = selected.summary;
      sourceText = analysis.document.text;
      roadmap = analysis.graph.nodes.map((node, index) => `${index + 1}. ${node.label.slice(0, 160)}: ${node.summary.slice(0, 200)}`).join("\n").slice(0, 8000);
    }
    if (
      [title, topic, summary, question].some((value) => typeof value !== "string") ||
      !title.trim() || !topic.trim() || !question.trim() ||
      title.length > 500 || topic.length > 500 || summary.length > 5000 || question.length > 2000
    ) {
      return res.status(400).json({ error: "A valid document, topic and question are required" });
    }
    if (!client) return res.status(503).json({ error: "LLM is not configured", code: "LLM_NOT_CONFIGURED" });

    try {
      const answer = await answerTopic(client, { title, topic, summary, question, sourceText, roadmap });
      return res.status(200).json({ answer });
    } catch (err) {
      return upstreamError(res, err);
    }
  });

  app.post("/api/analyze-url", async (req, res) => {
    const url = req.body?.url;

    if (typeof url !== "string" || !url.trim() || !isValidHttpUrl(url)) {
      return res.status(400).json({ error: "A valid HTTP or HTTPS URL is required" });
    }
    if (!client) return res.status(503).json({ error: "LLM is not configured", code: "LLM_NOT_CONFIGURED" });

    try {
      const parsedPage = await req.app.locals.parseDocument(url);
      const extracted = parsedPage.text?.trim() || "";
      if (!extracted || (extracted.length < 200 && /(?:enable|requires?|необходимо включить|потрібно ввімкнути).{0,30}javascript/i.test(extracted))) {
        return res.status(422).json({ error: "No readable document text was found. The page may require login or JavaScript.", code: "DOCUMENT_EMPTY" });
      }
      const graph = await analyzeDocument(client, parsedPage, req.body?.language);
      const documentId = saveAnalysis(parsedPage, graph);
      return res.status(200).json({ ...graph, documentId });
    } catch (err) {
      return upstreamError(res, err);
    }
  });

  app.post("/api/videos", async (req, res) => {
    const { documentId, topicId, language } = req.body || {};
    const analysis = getAnalysis(documentId);
    if (!analysis) return res.status(410).json({ error: "Document context expired. Analyze the document again.", code: "DOCUMENT_EXPIRED" });
    const topic = analysis.graph.nodes.find((node) => node.id === topicId);
    if (!topic || !["en", "uk"].includes(language)) return res.status(400).json({ error: "A valid topic and video language are required" });
    const key = config.youtubeApiKey?.trim();
    if (!key) return res.status(503).json({ error: "YouTube video search is not configured.", code: "VIDEO_NOT_CONFIGURED" });
    try {
      const heading = analysis.document.headings.find((item) => item.anchor && item.anchor === topic.anchor);
      const videos = await req.app.locals.searchVideos({ title: analysis.document.title, topic: topic.search_query || heading?.text || topic.label, topicUk: topic.search_query_uk, language, key });
      return res.json({ videos });
    } catch (error) {
      if (error instanceof VideoRateLimitError) return res.status(503).json({ error: "YouTube search is rate limited. Try again later.", code: "VIDEO_RATE_LIMITED" });
      return res.status(502).json({ error: "Video search is unavailable. Check the YouTube API configuration or try again later." });
    }
  });

  app.post("/api/speech", async (req, res) => {
    const controller = new AbortController();
    res.on("close", () => { if (!res.writableEnded) controller.abort(); });
    try {
      const audio = await req.app.locals.synthesizeSpeech(req.body?.text, {
        key: config.azureSpeechKey,
        region: config.azureSpeechRegion,
        signal: controller.signal,
      });
      if (!res.destroyed) res.type("audio/mpeg").send(audio);
    } catch (error) {
      if (res.destroyed) return;
      if (error instanceof SpeechError) return res.status(error.status).json({ code: error.code, error: "Speech synthesis is unavailable." });
      console.error("Speech synthesis failed.");
      return res.status(502).json({ code: "SPEECH_UNAVAILABLE", error: "Speech synthesis is unavailable." });
    }
  });

}
