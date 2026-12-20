import type { CommandRule } from "../types.ts";

/** Where a new command starts: line start, after a separator, or inside a subshell. */
const CMD_START = String.raw`(?:^|[;&|(\x60\n]|\$\()\s*`;
/** Optional `VAR=value` assignments and pass-through wrappers before the command. */
const PREFIX = String.raw`(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(?:(?:exec|env|nohup|time|command|xargs(?:\s+-\S+)*)\s+)*`;

const ELEVATORS: Array<{ re: RegExp; what: string }> = [
  {
    re: new RegExp(`${CMD_START}${PREFIX}(sudo|doas|pkexec|gsudo|run0)(?=\\s|$)`, "m"),
    what: "runs a command as root",
  },
  {
    re: new RegExp(`${CMD_START}${PREFIX}su(?:\\s+-[a-z]*)*\\s+(?:-c\\b|root\\b|-\\s|-$)`, "m"),
    what: "switches to another user with su",
  },
  {
    re: new RegExp(`${CMD_START}${PREFIX}runas(?:\\.exe)?\\s+\\/`, "im"),
    what: "runs a command as another Windows user",
  },
  {
    re: /\bStart-Process\b[^\n]*-Verb\s+['"]?RunAs\b/i,
    what: "starts an elevated Windows process",
  },
];

export const usesSudo: CommandRule = {
  id: "uses-sudo",
  title: "Runs with elevated privileges",
  severity: "medium",
  description:
    "The command elevates to root or administrator, so anything it runs can change your whole system, not just the repository.",
  fix: "Repository automation should not need root. Remove the elevation or document why it is required and make it an explicit manual step.",
  checkCommand(command) {
    const hit = ELEVATORS.find((e) => e.re.test(command));
    return hit ? [{ message: hit.what }] : [];
  },
};
