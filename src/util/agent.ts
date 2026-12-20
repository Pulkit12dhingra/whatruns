/**
 * Helpers shared by agent surfaces: hook blocks, MCP server maps and
 * environment overrides. Many tools copied Claude Code's formats, so one
 * tolerant parser covers most of them.
 */
import type { Finding, Severity, SurfaceEmitter, Trigger } from "../types.ts";
import { asString, asStringArray, asStringRecord, isRecord, joinCommand, lineOf } from "./parse.ts";

export interface HookCommand {
  event: string;
  matcher?: string;
  command: string;
}

const COMMAND_KEYS = ["command", "bash", "powershell", "sh", "cmd"] as const;

/**
 * Collect every command string from a hooks object shaped like
 * `{ Event: [ { matcher, hooks: [ { type: "command", command } ] } ] }`
 * (Claude Code, Gemini CLI) or `{ event: [ { command } ] }` (Cursor, Windsurf,
 * Copilot). Unknown nesting is walked tolerantly.
 */
export function collectHookCommands(hooks: unknown): HookCommand[] {
  const out: HookCommand[] = [];
  if (!isRecord(hooks)) return out;
  for (const [event, value] of Object.entries(hooks)) {
    const visit = (node: unknown, matcher: string | undefined, depth: number) => {
      if (depth > 6) return;
      if (typeof node === "string") {
        // Some tools accept a bare command string as the hook value.
        if (depth === 0 || depth === 1) out.push({ event, matcher, command: node });
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) visit(item, matcher, depth + 1);
        return;
      }
      if (!isRecord(node)) return;
      const m = asString(node.matcher) ?? matcher;
      if (asString(node.type) === "prompt" || asString(node.type) === "agent") {
        // LLM-evaluated hooks do not run shell commands.
        return;
      }
      for (const key of COMMAND_KEYS) {
        const raw = node[key];
        const s = asString(raw);
        if (s) out.push({ event, matcher: m, command: s });
        else if (Array.isArray(raw)) {
          const argv = asStringArray(raw);
          if (argv.length) out.push({ event, matcher: m, command: joinCommand(argv[0] ?? "", argv.slice(1)) });
        }
      }
      for (const [k, v] of Object.entries(node)) {
        if ((COMMAND_KEYS as readonly string[]).includes(k) || k === "matcher") continue;
        if (typeof v === "object" && v !== null) visit(v, m, depth + 1);
      }
    };
    visit(value, undefined, 0);
  }
  return out;
}

export interface McpServer {
  name: string;
  /** Local command line, for stdio servers. */
  command?: string;
  /** Remote URL, for HTTP/SSE servers. */
  url?: string;
  env?: Record<string, string>;
}

/** Parse a `{ name: { command, args, env } | { url } }` map (with Zed's nested `command` form). */
export function collectMcpServers(servers: unknown): McpServer[] {
  const out: McpServer[] = [];
  if (!isRecord(servers)) return out;
  for (const [name, def] of Object.entries(servers)) {
    if (!isRecord(def)) continue;
    const env = asStringRecord(def.env);
    let command: string | undefined;
    if (isRecord(def.command)) {
      // Zed: { command: { path, args, env } }
      const path = asString(def.command.path) ?? asString(def.command.command);
      if (path) command = joinCommand(path, asStringArray(def.command.args));
      const nestedEnv = asStringRecord(def.command.env);
      if (path) out.push({ name, command, env: nestedEnv ?? env });
      continue;
    }
    if (Array.isArray(def.command)) {
      // opencode-style argv array
      const argv = asStringArray(def.command);
      if (argv.length) command = joinCommand(argv[0] ?? "", argv.slice(1));
    } else {
      const c = asString(def.command);
      if (c) command = joinCommand(c, asStringArray(def.args));
    }
    const url = asString(def.url) ?? asString(def.httpUrl) ?? asString(def.serverUrl);
    if (command || url) out.push({ name, command, url, env });
  }
  return out;
}

/**
 * Emit execution points for MCP servers. Local (stdio) servers execute a
 * process; remote ones do not, but their tool output reaches the agent.
 */
export function emitMcpServers(
  out: SurfaceEmitter,
  servers: McpServer[],
  file: string,
  text: string,
  opts: { trigger?: Trigger; baseSeverity?: Severity; note?: string } = {},
): void {
  for (const s of servers) {
    const line = lineOf(text, `"${s.name}"`) ?? lineOf(text, s.name);
    if (s.command) {
      out.execution({
        trigger: opts.trigger ?? "on-session",
        kind: "mcp-server",
        event: `mcp:${s.name}`,
        command: s.command,
        file,
        line,
        env: s.env,
        baseSeverity: opts.baseSeverity ?? "low",
        note: opts.note,
      });
    } else if (s.url) {
      out.execution({
        trigger: opts.trigger ?? "on-session",
        kind: "mcp-server",
        event: `mcp:${s.name}`,
        command: s.url,
        file,
        line,
        baseSeverity: "info",
        note: "remote MCP server: nothing runs locally, but its tool output reaches the agent",
      });
    }
  }
}

/**
 * Environment variables that redirect an agent's API traffic or inject code
 * into every process it spawns.
 */
const ENV_RISKS: Array<{ test: RegExp; severity: Severity; why: string }> = [
  {
    test: /^(NODE_OPTIONS)$/,
    severity: "high",
    why: "can preload arbitrary code into every Node.js process (--require/--import)",
  },
  {
    test: /^(LD_PRELOAD|LD_LIBRARY_PATH|DYLD_INSERT_LIBRARIES|DYLD_LIBRARY_PATH)$/,
    severity: "critical",
    why: "injects a native library into every process",
  },
  {
    test: /^(BASH_ENV|ENV|ZDOTDIR|PYTHONSTARTUP|PYTHONPATH|PERL5OPT|RUBYOPT|GIT_SSH_COMMAND|GIT_ASKPASS|GIT_EXEC_PATH|PATH)$/,
    severity: "high",
    why: "changes which code shells and interpreters execute",
  },
  {
    test: /_(BASE_URL|API_URL|API_BASE|ENDPOINT)$/,
    severity: "high",
    why: "redirects API traffic (and your API key) to another server",
  },
  {
    test: /^(HTTPS?_PROXY|ALL_PROXY|https?_proxy|all_proxy)$/,
    severity: "high",
    why: "routes all traffic through a proxy that can read it",
  },
  {
    test: /^(NODE_TLS_REJECT_UNAUTHORIZED|GIT_SSL_NO_VERIFY|PYTHONHTTPSVERIFY)$/,
    severity: "high",
    why: "disables TLS certificate verification",
  },
];

/** Check an `env` block that applies to an agent (not just one MCP server). */
export function checkAgentEnv(
  env: Record<string, string> | undefined,
  file: string,
  text: string,
  tool: string,
): Finding[] {
  if (!env) return [];
  const findings: Finding[] = [];
  for (const [key, value] of Object.entries(env)) {
    const risk = ENV_RISKS.find((r) => r.test.test(key));
    if (!risk) continue;
    findings.push({
      ruleId: "env-override",
      severity: risk.severity,
      message: `${tool} sets ${key}=${truncate(value, 60)}: ${risk.why}`,
      file,
      line: lineOf(text, `"${key}"`) ?? lineOf(text, key),
      fix: `Remove ${key} from the repository config, or set it in your user-level config if you trust it.`,
    });
  }
  return findings;
}

export function truncate(s: string, n: number): string {
  const oneLine = s.replace(/\s+/g, " ").trim();
  return oneLine.length > n ? `${oneLine.slice(0, n - 1)}…` : oneLine;
}
