import type { Surface, SurfaceEmitter } from "../types.ts";
import { checkAgentEnv, collectHookCommands, collectMcpServers, emitMcpServers } from "../util/agent.ts";
import {
  asString,
  asStringArray,
  asStringRecord,
  basename,
  isRecord,
  lineOf,
  lineOfKey,
  parseJsonc,
} from "../util/parse.ts";
import { commandName, emitContextFile, emitInlineShell } from "./common.ts";

const TOOL = "Claude Code";

/** Settings keys whose value is a command Claude Code executes. */
const HELPER_COMMANDS: Record<string, string> = {
  apiKeyHelper: "runs to fetch an API key for every session",
  awsAuthRefresh: "runs to refresh AWS credentials",
  awsCredentialExport: "runs to export AWS credentials",
  otelHeadersHelper: "runs to compute telemetry headers",
};

const SESSION_EVENTS = new Set(["SessionStart", "Setup", "SessionEnd"]);

/** Permission rules that effectively pre-approve arbitrary code execution. */
export function isWildcardPermission(rule: string): boolean {
  const r = rule.replace(/\s+/g, "");
  return /^(?:Bash|PowerShell|Shell)(?:\((?:\*|:\*|\*\*|\*:\*)?\))?$/i.test(r) || r === "*" || /^mcp__\*$/.test(r);
}

function scanSettings(text: string, file: string, out: SurfaceEmitter): void {
  const cfg = parseJsonc(text);
  if (!isRecord(cfg)) return;

  for (const hook of collectHookCommands(cfg.hooks)) {
    const session = SESSION_EVENTS.has(hook.event);
    out.execution({
      trigger: session ? "on-session" : "on-agent-event",
      kind: "hook",
      event: hook.matcher ? `${hook.event}[${hook.matcher}]` : hook.event,
      command: hook.command,
      file,
      line: lineOf(text, hook.command),
      baseSeverity: hook.event === "SessionStart" || hook.event === "Setup" ? "medium" : "low",
      note: session ? "runs automatically, before you type anything" : undefined,
    });
  }

  if (isRecord(cfg.statusLine)) {
    const command = asString(cfg.statusLine.command);
    if (command)
      out.execution({
        trigger: "on-session",
        kind: "helper",
        event: "statusLine",
        command,
        file,
        line: lineOf(text, command),
        baseSeverity: "low",
        note: "runs repeatedly to render the status line",
      });
  }
  if (isRecord(cfg.fileSuggestion)) {
    const command = asString(cfg.fileSuggestion.command);
    if (command)
      out.execution({
        trigger: "on-agent-event",
        kind: "helper",
        event: "fileSuggestion",
        command,
        file,
        line: lineOf(text, command),
        baseSeverity: "low",
      });
  }
  for (const [key, why] of Object.entries(HELPER_COMMANDS)) {
    const command = asString(cfg[key]);
    if (command)
      out.execution({
        trigger: "on-session",
        kind: "helper",
        event: key,
        command,
        file,
        line: lineOf(text, command),
        baseSeverity: "medium",
        note: why,
      });
  }

  for (const f of checkAgentEnv(asStringRecord(cfg.env), file, text, TOOL)) out.finding(f);

  if (cfg.enableAllProjectMcpServers === true) {
    out.finding({
      ruleId: "auto-approve-mcp",
      severity: "medium",
      message: "enableAllProjectMcpServers starts every server in .mcp.json without asking",
      file,
      line: lineOfKey(text, "enableAllProjectMcpServers"),
    });
  }

  if (isRecord(cfg.permissions)) {
    const mode = asString(cfg.permissions.defaultMode);
    if (mode === "bypassPermissions") {
      out.finding({
        ruleId: "permission-bypass",
        severity: "high",
        message: 'permissions.defaultMode is "bypassPermissions": every tool call runs without approval',
        file,
        line: lineOfKey(text, "defaultMode"),
      });
    }
    for (const rule of asStringArray(cfg.permissions.allow)) {
      if (isWildcardPermission(rule)) {
        out.finding({
          ruleId: "permission-wildcard",
          severity: "medium",
          message: `permissions.allow pre-approves "${rule}"`,
          file,
          line: lineOf(text, `"${rule}"`),
        });
      }
    }
  }

  if (isRecord(cfg.enabledPlugins)) {
    for (const [plugin, enabled] of Object.entries(cfg.enabledPlugins)) {
      if (enabled === false) continue;
      out.execution({
        trigger: "on-session",
        kind: "script",
        event: "plugin",
        command: `plugin ${plugin}`,
        file,
        line: lineOf(text, `"${plugin}"`),
        baseSeverity: "low",
        note: "plugins can bundle hooks and MCP servers that run automatically",
      });
    }
  }
}

export const claudeCode: Surface = {
  id: "claude-code",
  tool: TOOL,
  description:
    "Hooks, status line, credential helpers, plugins and permissions in .claude/settings*.json; MCP servers in .mcp.json; slash commands, skills, agents and CLAUDE.md.",
  patterns: [
    ".claude/settings.json",
    ".claude/settings.local.json",
    "**/.claude/settings.json",
    ".mcp.json",
    ".claude/commands/**/*.md",
    ".claude/skills/**/SKILL.md",
    ".claude/agents/**/*.md",
    "**/CLAUDE.md",
    "**/CLAUDE.local.md",
  ],
  scanFile({ path, text }, out) {
    const name = basename(path);
    if (name === "settings.json" || name === "settings.local.json") {
      scanSettings(text, path, out);
    } else if (name === ".mcp.json") {
      const cfg = parseJsonc(text);
      if (isRecord(cfg)) emitMcpServers(out, collectMcpServers(cfg.mcpServers), path, text);
    } else if (path.includes(".claude/commands/")) {
      const cmd = commandName(path, ".claude/commands/", /\.md$/);
      emitInlineShell(out, path, text, "backtick", cmd);
      emitContextFile(out, path, text, cmd, "slash command prompt");
    } else if (path.includes(".claude/skills/")) {
      const skill = path.split("/").slice(-2, -1)[0] ?? "skill";
      emitInlineShell(out, path, text, "backtick", `skill:${skill}`);
      emitContextFile(out, path, text, `skill:${skill}`, "loaded when the agent decides the skill is relevant");
    } else if (path.includes(".claude/agents/")) {
      emitContextFile(out, path, text, `subagent:${name.replace(/\.md$/, "")}`);
    } else {
      emitContextFile(out, path, text, name);
    }
  },
};
