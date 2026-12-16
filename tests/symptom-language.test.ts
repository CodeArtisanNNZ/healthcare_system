import assert from "node:assert/strict";
import test from "node:test";
import { detectLanguage, normalizeConversationalText, recognizeKnownSymptoms } from "../src/lib/symptom-language";
import { classifyConceptMatches } from "../src/lib/clinical-reasoning";

const cases = [
  ["Fever", "fever"], ["fevr", "fever"], ["feveer", "fever"],
  ["জ্বর", "fever"], ["jor asche", "fever"], ["jwr", "fever"],
  ["matha beta", "headache"], ["matha ghurtese", "dizziness"],
  ["dom nite koshto hocche", "breathing_difficulty"],
  ["buk dhorfor kortese", "palpitations"],
  ["bomi bomi lagtese", "nausea"], ["gola betha", "sore_throat"],
  ["nak bondho", "nasal_congestion"],
] as const;
for (const [input, code] of cases) {
  test("recognizes " + input, () => {
    assert.ok(recognizeKnownSymptoms(input).some(match => match.code === code));
  });
}
test("does not interpret ordinary words as symptoms", () => {
  assert.deepEqual(recognizeKnownSymptoms("never cover the couch"), []);
});
test("nausea alone is not vomiting", () => {
  assert.deepEqual(recognizeKnownSymptoms("bomi bomi lagtese").map(item => item.code), ["nausea"]);
});
test("preserves negation and multiple symptoms", () => {
  const query = normalizeConversationalText("jor nai but kashi ache");
  const mentions = classifyConceptMatches(query, recognizeKnownSymptoms(query).map(item => ({
    concept_id: item.code, code: item.code, canonical_name: item.alias,
    canonical_bn: null, matched_alias: item.alias, normalized_query: query, score: 1,
  })));
  assert.equal(mentions.find(item => item.code === "fever")?.polarity, "absent");
  assert.equal(mentions.find(item => item.code === "cough")?.polarity, "present");
});
test("language follows original patient message", () => {
  assert.equal(detectLanguage("jor asche"), "banglish");
  assert.equal(detectLanguage("জ্বর"), "bn");
  assert.equal(detectLanguage("Fever"), "en");
});
