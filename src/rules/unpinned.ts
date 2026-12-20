import type { CommandRule, RuleHit } from "../types.ts";

/** Very small shell-ish tokenizer: splits on whitespace, respects simple quotes. */
export function tokenize(command: string): string[] {
  const out: string[] = [];
  const re = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g;
  for (let m = re.exec(command); m; m = re.exec(command)) {
    out.push(m[1] ?? m[2] ?? m[3] ?? "");
  }
  return out;
}

const RUNNERS: Record<string, { flagsWithValue: string[]; versionSep: "@" | "==" | "@|==" }> = {
  npx: { flagsWithValue: ["-p", "--package", "-c", "--call", "--cache", "--registry"], versionSep: "@" },
  bunx: { flagsWithValue: ["-p", "--package"], versionSep: "@" },
  "pnpm dlx": { flagsWithValue: ["--package"], versionSep: "@" },
  "yarn dlx": { flagsWithValue: ["-p", "--package"], versionSep: "@" },
  "npm exec": { flagsWithValue: ["-p", "--package", "-c", "--call"], versionSep: "@" },
  uvx: { flagsWithValue: ["--from", "--with", "--python", "-p", "--index", "--index-url"], versionSep: "@|==" },
  "uv tool run": { flagsWithValue: ["--from", "--with", "--python", "-p"], versionSep: "@|==" },
  "pipx run": { flagsWithValue: ["--spec", "--python", "--pip-args"], versionSep: "==" },
};

function isLocalOrUrl(spec: string): boolean {
  return /^(?:\.{0,2}\/|[A-Za-z]:\\|~|file:|https?:|git\+|github:)/.test(spec) || spec.includes("$");
}

/** Is a package spec pinned to an exact version? */
export function isPinned(spec: string, sep: "@" | "==" | "@|=="): boolean {
  let version: string | undefined;
  if (sep !== "@") {
    const i = spec.indexOf("==");
    if (i > 0) version = spec.slice(i + 2);
  }
  if (version === undefined && sep !== "==") {
    const at = spec.lastIndexOf("@");
    if (at > 0) version = spec.slice(at + 1);
  }
  if (!version) return false;
  return /^v?\d+(?:\.\d+){0,3}(?:[-+][0-9A-Za-z.-]+)?$/.test(version);
}

function checkRunner(tokens: string[], start: number, name: string): RuleHit | undefined {
  const cfg = RUNNERS[name];
  if (!cfg) return undefined;
  let fromSpec: string | undefined;
  for (let i = start; i < tokens.length; i++) {
    const t = tokens[i] ?? "";
    if (t === "--") continue;
    if (t.startsWith("-")) {
      const [flag, inline] = t.split("=", 2) as [string, string | undefined];
      if (cfg.flagsWithValue.includes(flag)) {
        const value = inline ?? tokens[++i];
        if ((flag === "--from" || flag === "--spec" || flag === "-p" || flag === "--package") && value)
          fromSpec = value;
      }
      continue;
    }
    const spec = fromSpec ?? t;
    if (isLocalOrUrl(spec)) return undefined;
    if (isPinned(spec, cfg.versionSep)) return undefined;
    return {
      message: `\`${name} ${spec}\` runs whatever version of "${spec.replace(/@[^@/]*$|==.*$/, "")}" the registry serves at that moment`,
    };
  }
  return undefined;
}

export function findUnpinned(command: string): RuleHit[] {
  const hits: RuleHit[] = [];
  // Split on shell control operators so each simple command is checked.
  for (const segment of command.split(/&&|\|\||[;|\n]/)) {
    const tokens = tokenize(segment.trim());
    for (let i = 0; i < tokens.length; i++) {
      const base = (tokens[i] ?? "").replace(/^.*[\\/]/, "").replace(/\.(?:cmd|exe)$/i, "");
      const two = `${base} ${tokens[i + 1] ?? ""}`;
      const three = `${two} ${tokens[i + 2] ?? ""}`;
      let hit: RuleHit | undefined;
      if (RUNNERS[three]) hit = checkRunner(tokens, i + 3, three);
      else if (RUNNERS[two]) hit = checkRunner(tokens, i + 2, two);
      else if (RUNNERS[base]) hit = checkRunner(tokens, i + 1, base);
      if (hit) {
        hits.push(hit);
        break;
      }
      if (RUNNERS[base] || RUNNERS[two] || RUNNERS[three]) break;
    }
  }
  return hits;
}

export const unpinnedRunner: CommandRule = {
  id: "unpinned-package",
  title: "Runs an unpinned package from a registry",
  severity: "medium",
  description:
    "Package runners like npx, uvx and pipx download and execute the latest published version. A compromised or typo-squatted package runs with your permissions.",
  fix: "Pin an exact version (npx -y pkg@1.2.3, uvx pkg==1.2.3) or install the tool as a locked dependency.",
  checkCommand(command) {
    return findUnpinned(command);
  },
};
