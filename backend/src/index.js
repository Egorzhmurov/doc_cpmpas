import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import OpenAI from "openai";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseUrl } from "./parser.js";

const currentDirectory = dirname(fileURLToPath(import.meta.url));
const backendDirectory = resolve(currentDirectory, "..");
dotenv.config({ path: resolve(backendDirectory, "../.env") });

const app = express();
const client = new OpenAI({
  apiKey: process.env.LLM_API_KEY,
  baseURL: process.env.LLM_BASE_URL,
});

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
}

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.post("/api/ask", async (req, res) => {
  const { title, topic, summary, question } = req.body || {};
  if (
    [title, topic, summary, question].some((value) => typeof value !== "string") ||
    !title.trim() || !topic.trim() || !question.trim() ||
    title.length > 500 || topic.length > 500 || summary.length > 5000 || question.length > 2000
  ) {
    return res.status(400).json({ error: "A valid document, topic and question are required" });
  }

  try {
    const completion = await client.chat.completions.create({
      model: process.env.LLM_MODEL || "deepseek-chat",
      messages: [
        {
          role: "system",
          content: "Answer the question using the provided topic summary as context. The summary may be incomplete: do not claim details are in the source unless the summary supports them. If the context is insufficient, say so. Reply in the language of the question.",
        },
        {
          role: "user",
          content: JSON.stringify({ title, topic, summary, question }),
        },
      ],
    });
    const answer = completion.choices[0]?.message?.content?.trim();
    if (!answer) {
      throw new Error("The LLM returned an empty response");
    }
    return res.status(200).json({ answer });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.post("/api/analyze-url", async (req, res) => {
  const url = req.body?.url;

  if (typeof url !== "string" || !url.trim() || !isValidHttpUrl(url)) {
    return res.status(400).json({ error: "A valid HTTP or HTTPS URL is required" });
  }

  try {
    const parsedPage = await parseUrl(url);
    const completion = await client.chat.completions.create({
      model: process.env.LLM_MODEL || "deepseek-chat",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `Return ONLY a valid JSON object matching this exact schema:
{
  "title": "string",
  "nodes": [
    {
      "id": "string",
      "label": "string",
      "summary": "string",
      "anchor": "string | null"
    }
  ],
  "edges": [
    {
      "source": "string",
      "target": "string"
    }
  ]
}
Use only real anchors from the extracted headings list. Never invent anchors. Use null when a node has no matching heading anchor.`,
        },
        {
          role: "user",
          content: JSON.stringify({
            title: parsedPage.title,
            headings: parsedPage.headings,
            text: parsedPage.text,
          }),
        },
      ],
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      throw new Error("The LLM returned an empty response");
    }

    const result = JSON.parse(content);
    if (
      !result ||
      typeof result.title !== "string" ||
      !Array.isArray(result.nodes) ||
      !Array.isArray(result.edges)
    ) {
      throw new Error("The LLM response does not match the required graph schema");
    }

    const validAnchors = new Set(
      parsedPage.headings
        .map((heading) => heading.anchor)
        .filter((anchor) => anchor !== null),
    );

    const nodes = result.nodes.map((node) => {
      if (
        !node ||
        typeof node.id !== "string" ||
        typeof node.label !== "string" ||
        typeof node.summary !== "string" ||
        (node.anchor !== null && typeof node.anchor !== "string")
      ) {
        throw new Error("The LLM response contains a node that does not match the required schema");
      }

      return {
        id: node.id,
        label: node.label,
        summary: node.summary,
        anchor: node.anchor !== null && validAnchors.has(node.anchor) ? node.anchor : null,
      };
    });

    const edges = result.edges.map((edge) => {
      if (
        !edge ||
        typeof edge.source !== "string" ||
        typeof edge.target !== "string"
      ) {
        throw new Error("The LLM response contains an edge that does not match the required schema");
      }

      return { source: edge.source, target: edge.target };
    });

    return res.status(200).json({
      title: result.title,
      nodes,
      edges,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

const port = process.env.PORT || 3001;
app.listen(port, () => {
  console.log(`Backend listening at http://localhost:${port}`);
});
