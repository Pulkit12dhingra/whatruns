import type { CommandRule } from "../types.ts";

const TOKEN_PATTERNS: Array<{ re: RegExp; what: string }> = [
  { re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/, what: "GitHub token" },
  { re: /\bgithub_pat_[A-Za-z0-9_]{60,}\b/, what: "GitHub fine-grained token" },
  { re: /\bglpat-[A-Za-z0-9_-]{20,}\b/, what: "GitLab token" },
  { re: /\bsk-ant-[A-Za-z0-9_-]{20,}/, what: "Anthropic API key" },
  { re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/, what: "OpenAI-style API key" },
  { re: /\bAKIA[0-9A-Z]{16}\b/, what: "AWS access key id" },
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/, what: "Google API key" },
  { re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/, what: "Slack token" },
  { re: /\bnpm_[A-Za-z0-9]{36}\b/, what: "npm token" },
  { re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/, what: "private key" },
];

export function findSecrets(text: string): string[] {
  return TOKEN_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.what);
}

export const hardcodedSecret: CommandRule = {
  id: "hardcoded-secret",
  title: "Hard-coded credential",
  severity: "high",
  description:
    "A token or key is committed in a command line or in an environment block of a tool config. Anyone with read access to the repository can use it.",
  fix: "Revoke the credential, remove it from history, and reference an environment variable instead.",
  checkCommand(command, exec) {
    const haystack = [command, ...Object.values(exec.env ?? {})].join("\n");
    return findSecrets(haystack).map((what) => ({ message: `contains a hard-coded credential (${what})` }));
  },
};
