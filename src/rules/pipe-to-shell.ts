import type { CommandRule } from "../types.ts";

const FETCHERS = "(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)";
const INTERPRETERS = String.raw`(?:sudo\s+)?(?:env\s+)?(?:ba|z|da|k|fi)?sh|python[0-9.]*|node|deno|bun|perl|ruby|php|iex|invoke-expression|pwsh|powershell(?:\.exe)?`;

const PATTERNS: RegExp[] = [
  // curl https://x | sh
  new RegExp(String.raw`\b${FETCHERS}\b[^\n]*?\|\s*(?:${INTERPRETERS})\b`, "i"),
  // sh -c "$(curl ...)"   bash <(curl ...)   eval "$(wget -O- ...)"
  new RegExp(String.raw`\b(?:(?:ba|z|da|k)?sh|eval|source)\s+(?:-c\s+)?["']?(?:\$\(|<\(|\x60)\s*${FETCHERS}\b`, "i"),
  // iex (iwr https://x)   iex (New-Object Net.WebClient).DownloadString(...)
  /\b(?:iex|invoke-expression)\b[\s(]*(?:\(?\s*(?:iwr|irm|invoke-webrequest|invoke-restmethod)\b|\(?\s*new-object\s+(?:system\.)?net\.webclient)/i,
  /\.downloadstring\s*\(/i,
  // python -c "import urllib...;exec(...)"
  /\b(?:python[0-9.]*|node|deno|bun)\s+-[ce]\s+[^\n]*(?:urlopen|requests\.get|fetch\(|https?\.get)[^\n]*(?:exec|eval|Function)\s*\(/i,
];

export function isPipeToShell(command: string): boolean {
  return PATTERNS.some((p) => p.test(command));
}

export const pipeToShell: CommandRule = {
  id: "pipe-to-shell",
  title: "Downloads and executes remote code",
  severity: "critical",
  description:
    "The command fetches content from the network and pipes it straight into an interpreter. Whoever controls that URL (today or tomorrow) runs code on your machine.",
  fix: "Vendor the script into the repository and review it, or pin it by checksum before executing.",
  checkCommand(command) {
    return isPipeToShell(command) ? [{ message: "downloads remote content and executes it in an interpreter" }] : [];
  },
};
