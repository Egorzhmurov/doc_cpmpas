export function phonemeIds(phonemes, map) {
  if (!Array.isArray(phonemes) || !map?.["^"] || !map?.["_"] || !map?.["$"]) {
    throw new Error("Invalid phoneme data");
  }
  const ids = [...map["^"], ...map["_"]];
  let mapped = 0;
  for (const phoneme of phonemes) {
    if (map[phoneme]) {
      ids.push(...map[phoneme], ...map["_"]);
      mapped += 1;
    }
  }
  if (!mapped) throw new Error("No supported phonemes");
  ids.push(...map["$"]);
  return ids;
}
