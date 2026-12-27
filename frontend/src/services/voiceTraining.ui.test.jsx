import { expect, it } from "vitest";
import { encodeVoiceWav } from "./voiceTraining.js";

it("encodes 16 kHz mono PCM for the local training service", () => {
  const raw = atob(encodeVoiceWav(new Float32Array([0, 0.5, -0.5])));
  const bytes = Uint8Array.from(raw, (character) => character.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  expect(raw.slice(0, 4)).toBe("RIFF");
  expect(raw.slice(8, 12)).toBe("WAVE");
  expect(view.getUint16(22, true)).toBe(1);
  expect(view.getUint32(24, true)).toBe(16000);
  expect(view.getUint32(40, true)).toBe(6);
  expect(view.getInt16(46, true)).toBeGreaterThan(0);
  expect(view.getInt16(48, true)).toBeLessThan(0);
});
