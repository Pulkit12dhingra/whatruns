import type { CommandRule } from "../types.ts";

const PATTERNS: Array<{ re: RegExp; what: string }> = [
  { re: /\bbase64\s+(?:-d|--decode|-D)\b/i, what: "decodes a base64 payload" },
  { re: /\bFromBase64String\s*\(/i, what: "decodes a base64 payload" },
  {
    re: /\b(?:pwsh|powershell)(?:\.exe)?\b[^\n]*\s-(?:e|ec|enc|encodedcommand)\s+[A-Za-z0-9+/=]{16,}/i,
    what: "runs an encoded PowerShell command",
  },
  { re: /\batob\s*\(|Buffer\.from\([^)]*['"]base64['"]/i, what: "decodes a base64 payload" },
  {
    re: /\b(?:python[0-9.]*|node|perl|ruby)\s+-[ce]\b[^\n]*\b(?:exec|eval)\s*\(/i,
    what: "evaluates dynamically built code",
  },
  { re: /(?:^|[\s;&|])eval\s+["'$]/, what: "evaluates dynamically built shell code" },
  { re: /(?:\\x[0-9a-f]{2}){8,}/i, what: "contains hex-escaped bytes" },
  { re: /(?:^|[\s"'=])[A-Za-z0-9+/]{80,}={0,2}(?=$|[\s"'|;])/, what: "contains a long base64-like blob" },
  { re: /\bxxd\s+-r\b|\bopenssl\s+(?:enc|base64)\s+-d\b/i, what: "decodes an embedded payload" },
];

export const obfuscation: CommandRule = {
  id: "obfuscated-command",
  title: "Obfuscated or dynamically evaluated command",
  severity: "high",
  description:
    "The command hides what it does behind an encoding or dynamic evaluation. Legitimate setup scripts almost never need this.",
  fix: "Replace the encoded payload with a plain, reviewable script committed to the repository.",
  checkCommand(command) {
    const hits = new Set<string>();
    for (const p of PATTERNS) if (p.re.test(command)) hits.add(p.what);
    return [...hits].map((message) => ({ message }));
  },
};
