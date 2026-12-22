/** Phase 4 isolated developer tooling. All offsets are UTF-16 indices into original input. */
export type LanguageHint = "en" | "bn" | "banglish" | "mixed" | "unknown";
export type TextToken = {
  text: string;
  normalized: string;
  start: number;
  end: number;
  normalizedStart: number;
  normalizedEnd: number;
  kind: "word" | "number" | "punctuation";
  script: "latin" | "bengali" | "mixed" | "other" | "neutral";
  language?: LanguageHint;
  repeatedVariant?: string;
};
export type NormalizedMultilingual = {
  original: string;
  normalized: string;
  offsets: readonly { start: number; end: number }[];
  tokens: readonly TextToken[];
};

const segmentation = new Intl.Segmenter("und", { granularity: "grapheme" });
const digits = "০১২৩৪৫৬৭৮৯";

function scriptOf(text: string): TextToken["script"] {
  const lt = /\p{Script=Latin}/u.test(text);
  const bn = /\p{Script=Bengali}/u.test(text);
  const other = [...text].some(c => /\p{L}/u.test(c) && !/\p{Script=Latin}|\p{Script=Bengali}/u.test(c));
  if (other) return lt || bn ? "mixed" : "other";
  return lt && bn ? "mixed" : lt ? "latin" : bn ? "bengali" : "neutral";
}

/** Grapheme normalization maps every resulting UTF-16 unit to its complete input grapheme.
 * Whitespace runs map to their entire original span. Leading/trailing whitespace is omitted.
 */
export function normalizeMultilingual(input: string): NormalizedMultilingual {
  let normalized = "";
  const offsets: { start: number; end: number }[] = [];
  let spaceStart = -1, spaceEnd = -1;
  const append = (text: string, start: number, end: number) => {
    normalized += text;
    for (let i=0;i<text.length;i++) offsets.push({start,end});
  };
  for (const item of segmentation.segment(input)) {
    const start = item.index;
    const end = start + item.segment.length;
    if (/^\s+$/u.test(item.segment)) {
      if (normalized.length) { if(spaceStart<0) spaceStart=start; spaceEnd=end; }
      continue;
    }
    if (spaceStart>=0) { append(" ",spaceStart,spaceEnd); spaceStart=-1; spaceEnd=-1; }
    const text = item.segment.normalize("NFC").toLowerCase().replace(/[০-৯]/gu,d=>String(digits.indexOf(d)));
    append(text,start,end);
  }
  const tokens: TextToken[] = [];
  // Mixed adjacent letters are retained as a token; spaces and sentence punctuation remain boundaries.
  const pattern = /[\p{L}\p{M}\u200C\u200D]+|\p{Nd}+|[^\s]/gu;
  for (const m of normalized.matchAll(pattern)) {
    const normalizedStart = m.index!;
    const normalizedEnd = normalizedStart + m[0].length;
    const start = offsets[normalizedStart].start;
    const end = offsets[normalizedEnd-1].end;
    const text = input.slice(start,end);
    const kind = /^\p{Nd}+$/u.test(m[0]) ? "number" : /[\p{L}\p{M}]/u.test(m[0]) ? "word" : "punctuation";
    const script = kind === "word" ? scriptOf(m[0]) : "neutral";
    // Optional lexical search cue only; never alter canonical normalized text, Bangla signs, or digits.
    const repeatedVariant = script === "latin" ? m[0].replace(/([a-z])\1{2,}/gu, "$1$1") : m[0];
    tokens.push({text,normalized:m[0],start,end,normalizedStart,normalizedEnd,kind,script,
      ...(repeatedVariant !== m[0] ? {repeatedVariant} : {})});
  }
  return {original:input,normalized,offsets,tokens};
}
