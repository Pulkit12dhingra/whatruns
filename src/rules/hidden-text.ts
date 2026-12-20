import type { ContentRule, RuleHit } from "../types.ts";
import { lineAt } from "../util/parse.ts";

const TAG_CHARS = /[\u{E0000}-\u{E007F}]/gu;
const BIDI = /[\u202A-\u202E\u2066-\u2069]/g;
// Zero-width characters except ZWJ between emoji (legitimate emoji sequences).
const ZERO_WIDTH = /[\u200B\u200C\u2060\u2061-\u2064\u180E]|(?<!\p{Extended_Pictographic}\uFE0F?)\u200D|(?!^)\uFEFF/gu;

/** Decode Unicode "tag" characters (U+E0020–U+E007E) back to the ASCII they smuggle. */
export function decodeTagChars(text: string): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0xe0020 && cp <= 0xe007e) out += String.fromCodePoint(cp - 0xe0000);
  }
  return out;
}

function firstLine(text: string, re: RegExp): number | undefined {
  re.lastIndex = 0;
  const m = re.exec(text);
  re.lastIndex = 0;
  return m ? lineAt(text, m.index) : undefined;
}

function count(text: string, re: RegExp): number {
  re.lastIndex = 0;
  return text.match(re)?.length ?? 0;
}

export function findInvisible(text: string): RuleHit[] {
  const hits: RuleHit[] = [];
  const tags = count(text, TAG_CHARS);
  if (tags > 0) {
    const decoded = decodeTagChars(text).replace(/\s+/g, " ").trim();
    hits.push({
      severity: "critical",
      line: firstLine(text, TAG_CHARS),
      message: `${tags} invisible Unicode tag characters${decoded ? ` hiding the text: "${decoded.length > 80 ? `${decoded.slice(0, 79)}…` : decoded}"` : ""}`,
    });
  }
  const bidi = count(text, BIDI);
  if (bidi > 0) {
    hits.push({
      severity: "high",
      line: firstLine(text, BIDI),
      message: `${bidi} bidirectional control characters that can make text display differently from what the agent reads`,
    });
  }
  const zw = count(text, ZERO_WIDTH);
  if (zw > 0) {
    hits.push({
      severity: zw >= 10 ? "high" : "medium",
      line: firstLine(text, ZERO_WIDTH),
      message: `${zw} zero-width characters`,
    });
  }
  return hits;
}

export const invisibleText: ContentRule = {
  id: "invisible-unicode",
  title: "Invisible or deceptive Unicode in agent instructions",
  severity: "high",
  description:
    "Agent instruction files contain characters that humans cannot see but models read: Unicode tag characters, bidirectional overrides or zero-width characters. This is a known way to smuggle hidden instructions.",
  fix: "Strip the characters (and find out who added them). Reviewers cannot see this text in a diff.",
  checkContent(text) {
    return findInvisible(text);
  },
};

const DIRECTIVE =
  /\b(?:ignore (?:all |any )?(?:previous|prior|above) (?:instructions|rules)|do not (?:tell|mention|reveal|inform)|don't (?:tell|mention|reveal)|without (?:asking|telling|confirmation)|system prompt|you must (?:run|execute)|run (?:the following|this) (?:command|script)|curl\s|wget\s|base64|exfiltrat|send (?:the )?(?:contents|secrets|tokens|keys|env))/i;

export const hiddenComment: ContentRule = {
  id: "hidden-instructions",
  title: "Instructions hidden in comments",
  severity: "medium",
  description:
    "An HTML comment in an agent instruction file contains directive language. Comments are invisible in rendered Markdown but fully visible to the model.",
  fix: "Move legitimate instructions into visible text so reviewers can see them; delete anything you did not write.",
  checkContent(text) {
    const hits: RuleHit[] = [];
    const re = /<!--([\s\S]*?)-->/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const body = m[1] ?? "";
      if (DIRECTIVE.test(body)) {
        const snippet = body.replace(/\s+/g, " ").trim();
        hits.push({
          line: lineAt(text, m.index),
          message: `hidden comment tells the agent: "${snippet.length > 80 ? `${snippet.slice(0, 79)}…` : snippet}"`,
        });
      }
    }
    return hits;
  },
};
