import assert from "node:assert/strict";
import test from "node:test";
import { classifyConceptMatches, conversationalFollowUpReply, type ClinicalConceptMatch, type FollowUpQuestion } from "../src/lib/clinical-reasoning";

function match(alias: string, query: string): ClinicalConceptMatch {
  return { concept_id: alias, code: alias, canonical_name: alias, canonical_bn: null, matched_alias: alias, score: 1, normalized_query: query };
}

for (const [query, absent, present] of [
  ["no fever but chest pain", "fever", "chest pain"],
  ["jor nai kintu buk betha", "jor", "buk betha"],
  ["জ্বর নেই কিন্তু বুকে ব্যথা", "জ্বর", "বুকে ব্যথা"],
]) {
  test("separate negated and positive symptoms: " + query, () => {
    const results = classifyConceptMatches(query, [match(absent, query), match(present, query)]);
    assert.equal(results[0].polarity, "absent");
    assert.equal(results[1].polarity, "present");
  });
}

test("follow-up contains only the localized question", () => {
  const question: FollowUpQuestion = {
    id: "duration", concept_id: "headache", attribute_key: "duration",
    question_en: "When did it start?", question_bn: "কখন শুরু হয়েছে?",
    question_banglish: "Kokhon shuru hoyeche?", answer_type: "text",
    options: [], priority: 1, required: true,
  };
  assert.equal(conversationalFollowUpReply(question, "bn", []), question.question_bn);
  assert.equal(conversationalFollowUpReply(question, "en", []), question.question_en);
  assert.equal(conversationalFollowUpReply(question, "banglish", []), question.question_banglish);
});
