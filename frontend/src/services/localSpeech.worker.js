import { env, pipeline } from "@huggingface/transformers";
import wasmModule from "../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url";
import wasmBinary from "../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url";

env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
env.backends.onnx.wasm.wasmPaths = { mjs: wasmModule, wasm: wasmBinary };

let transcriber;
self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") {
      transcriber = await pipeline("automatic-speech-recognition", "Xenova/whisper-tiny", {
        revision: "5332fcc35e32a33b86612b9a57a89be7906102b1",
        dtype: "q8",
        device: "wasm",
        progress_callback: (progress) => {
          if (progress.status === "progress" && Number.isFinite(progress.progress)) {
            self.postMessage({ type: "progress", percent: Math.round(progress.progress) });
          }
        },
      });
      self.postMessage({ type: "ready" });
    } else if (data.type === "transcribe" && transcriber) {
      const result = await transcriber(data.samples, {
        language: data.language === "uk" ? "ukrainian" : "english",
        task: "transcribe",
      });
      self.postMessage({ type: "result", text: result.text });
    }
  } catch {
    self.postMessage({ type: "error", stage: data.type });
  }
};
