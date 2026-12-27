import * as ort from "onnxruntime-web/wasm";
// The pinned web package exposes its phonemizer only as this bundled module.
import { createPiperPhonemize } from "../../node_modules/@mintplex-labs/piper-tts-web/dist/piper-o91UDS6e.js";
import piperData from "@diffusionstudio/piper-wasm/build/piper_phonemize.data?url";
import piperWasm from "@diffusionstudio/piper-wasm/build/piper_phonemize.wasm?url";
import ortWasm from "../../node_modules/onnxruntime-web/dist/ort-wasm.wasm?url";
import ortSimd from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd.wasm?url";
import { phonemeIds } from "./localTtsPhonemes.js";

const MODEL_BASE = "https://huggingface.co/diffusionstudio/piper-voices/resolve/840e38a7e26d813bd6221b78cfbaefa3585b3f71";
const VOICES = {
  uk: { path: "uk/uk_UA/lada/x_low/uk_UA-lada-x_low.onnx", bytes: 20628813, configBytes: 4186 },
  en: { path: "en/en_US/ljspeech/medium/en_US-ljspeech-medium.onnx", bytes: 63531379, configBytes: 4972 },
};

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { "ort-wasm.wasm": ortWasm, "ort-wasm-simd.wasm": ortSimd };

let model;
let config;

async function cacheDirectory() {
  if (!navigator.storage?.getDirectory) return null;
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle("doccompass-piper-v1", { create: true });
  } catch (error) {
    console.warn("Local voice cache is unavailable:", error.name);
    return null;
  }
}

async function loadAsset(directory, path, expectedBytes) {
  const name = path.split("/").at(-1);
  if (directory) {
    try {
      const file = await (await directory.getFileHandle(name)).getFile();
      if (file.size === expectedBytes) return await file.arrayBuffer();
      await directory.removeEntry(name);
    } catch (error) {
      if (error.name !== "NotFoundError") console.warn("Could not read local voice cache:", error.name);
    }
  }
  const response = await fetch(`${MODEL_BASE}/${path}`);
  if (!response.ok) throw new Error(`Voice download failed (${response.status})`);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== expectedBytes) throw new Error("Incomplete voice download");
  if (directory) {
    try {
      const file = await directory.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(bytes);
      await writable.close();
    } catch (error) {
      console.warn("Could not cache local voice:", error.name);
    }
  }
  return bytes;
}

async function load(language) {
  const voice = VOICES[language] || VOICES.en;
  const directory = await cacheDirectory();
  const configBytes = await loadAsset(directory, `${voice.path}.json`, voice.configBytes);
  config = JSON.parse(new TextDecoder().decode(configBytes));
  if (!config.phoneme_id_map || !config.espeak?.voice) throw new Error("Invalid voice configuration");
  const bytes = await loadAsset(directory, voice.path, voice.bytes);
  model = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
}

function waveBlob(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset, text) => [...text].forEach((character, i) => view.setUint8(offset + i, character.charCodeAt(0)));
  write(0, "RIFF"); view.setUint32(4, buffer.byteLength - 8, true);
  write(8, "WAVE"); write(12, "fmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, "data"); view.setUint32(40, samples.length * 2, true);
  samples.forEach((value, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, value)) * 32767, true));
  return new Blob([buffer], { type: "audio/wav" });
}

async function synthesize(text) {
  let phonemes;
  const phonemizer = await createPiperPhonemize({
    print: (line) => { phonemes = JSON.parse(line).phonemes; },
    printErr: (line) => console.warn("Piper phonemizer:", line),
    locateFile: (name) => name.endsWith(".wasm") ? piperWasm : name.endsWith(".data") ? piperData : name,
  });
  phonemizer.callMain(["-l", config.espeak.voice, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"]);
  if (!Array.isArray(phonemes)) throw new Error("Phonemizer did not return phonemes");
  const ids = phonemeIds(phonemes, config.phoneme_id_map);
  const feeds = {
    input: new ort.Tensor("int64", ids, [1, ids.length]),
    input_lengths: new ort.Tensor("int64", [ids.length]),
    scales: new ort.Tensor("float32", [config.inference.noise_scale, config.inference.length_scale, config.inference.noise_w]),
  };
  if (Object.keys(config.speaker_id_map || {}).length) feeds.sid = new ort.Tensor("int64", [0]);
  const { output } = await model.run(feeds);
  return waveBlob(output.data, config.audio.sample_rate);
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      await load(data.language);
      self.postMessage({ type: "ready" });
    } else if (data.type === "synthesize" && model) {
      const audio = await synthesize(data.text);
      if (audio.size <= 44) throw new Error("Empty speech audio");
      self.postMessage({ type: "audio", audio });
    }
  } catch (error) {
    self.postMessage({ type: "error", stage: data.type, detail: String(error?.message || error) });
  }
};
