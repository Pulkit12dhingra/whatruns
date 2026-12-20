import { type ParseError, parse as parseJsoncRaw } from "jsonc-parser";
import { parse as parseToml } from "smol-toml";
import { parse as parseYamlRaw } from "yaml";

/** Parse JSON with comments / trailing commas (as VS Code, Cursor and Zed allow). */
export function parseJsonc(text: string): unknown {
  const errors: ParseError[] = [];
  const value = parseJsoncRaw(text, errors, {
    allowTrailingComma: true,
    disallowComments: false,
    allowEmptyContent: true,
  });
  return value;
}

export function parseYaml(text: string): unknown {
  try {
    return parseYamlRaw(text, { strict: false, uniqueKeys: false });
  } catch {
    return undefined;
  }
}

export function safeToml(text: string): unknown {
  try {
    return parseToml(text);
  } catch {
    return undefined;
  }
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export function asStringRecord(v: unknown): Record<string, string> | undefined {
  if (!isRecord(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v)) {
    if (typeof val === "string") out[k] = val;
    else if (typeof val === "number" || typeof val === "boolean") out[k] = String(val);
  }
  return out;
}

/** Quote an argument for display if it contains whitespace. */
function displayArg(a: string): string {
  return /[\s"']/.test(a) ? JSON.stringify(a) : a;
}

/** Join a command and its argv into a single display string. */
export function joinCommand(command: string, args: readonly string[] = []): string {
  return [command, ...args].map((a, i) => (i === 0 ? a : displayArg(a))).join(" ");
}

/**
 * 1-based line number of the first occurrence of `needle` in `text` (trying the
 * raw value and its JSON-escaped form). Returns undefined if not found.
 */
export function lineOf(text: string, needle: string | undefined, fromLine = 1): number | undefined {
  if (!needle) return undefined;
  const start = offsetOfLine(text, fromLine);
  const candidates = [needle, JSON.stringify(needle).slice(1, -1)];
  const firstLine = needle.split("\n")[0];
  if (firstLine && firstLine !== needle) candidates.push(firstLine);
  for (const c of candidates) {
    if (!c) continue;
    const idx = text.indexOf(c, start);
    if (idx >= 0) return lineAt(text, idx);
  }
  return undefined;
}

/** 1-based line of a character offset. */
export function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < text.length; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

function offsetOfLine(text: string, line: number): number {
  if (line <= 1) return 0;
  let current = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      current++;
      if (current === line) return i + 1;
    }
  }
  return 0;
}

/** Line of a JSON/YAML key (`"key"` or `key:`), used to anchor findings. */
export function lineOfKey(text: string, key: string): number | undefined {
  const re = new RegExp(`(["']?)${escapeRegExp(key)}\\1\\s*[:=]`);
  const m = re.exec(text);
  return m ? lineAt(text, m.index) : undefined;
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function basename(path: string): string {
  const i = path.lastIndexOf("/");
  return i >= 0 ? path.slice(i + 1) : path;
}

export function dirname(path: string): string {
  const i = path.lastIndexOf("/");
  return i >= 0 ? path.slice(0, i) : "";
}
