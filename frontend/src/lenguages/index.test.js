import test from "node:test";
import assert from "node:assert/strict";
import { makeDemo, messages, resolveLanguage } from "./index.js";

test("saved language takes precedence over browser language with English fallback", () => {
  assert.equal(resolveLanguage("uk", "en-US"), "uk");
  assert.equal(resolveLanguage(null, "uk-UA"), "uk");
  assert.equal(resolveLanguage("unsupported", "ru-RU"), "ru");
  assert.equal(resolveLanguage(null, "fr-FR"), "en");
});

test("all interface translations and demo nodes are available in each language", () => {
  const keys = Object.keys(messages.en).sort();
  for (const language of ["ru", "uk", "en"]) {
    assert.deepEqual(Object.keys(messages[language]).sort(), keys);
    assert.equal(makeDemo(language).nodes.length, 9);
    assert.ok(makeDemo(language).nodes.every((node) => node.label && node.summary));
  }
  assert.notEqual(makeDemo("uk").nodes[1].label, makeDemo("en").nodes[1].label);
});
