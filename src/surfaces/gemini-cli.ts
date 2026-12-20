import type { Surface } from "../types.ts";
import { checkAgentEnv, collectHookCommands, collectMcpServers, emitMcpServers } from "../util/agent.ts";
import { asString, basename, isRecord, lineOf, parseJsonc, safeToml } from "../util/parse.ts";
import { commandName, emitContextFile, emitInlineShell } from "./common.ts";

const TOOL = "Gemini CLI";

/** Parse a dotenv file into a record (no interpolation). */
export function parseDotenv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    env[m[1] ?? ""] = (m[2] ?? "").replace(/^(['"])(.*)\1$/, "$2");
  }
  return env;
}

export const geminiCli: Surface = {
  id: "gemini-cli",
  tool: TOOL,
  description:
    "MCP servers, hooks and tool discovery commands in .gemini/settings.json; custom commands with !{shell} in .gemini/commands; .gemini/.env; GEMINI.md.",
  patterns: [".gemini/settings.json", ".gemini/.env", ".gemini/commands/**/*.toml", "**/GEMINI.md"],
  scanFile({ path, text }, out) {
    const name = basename(path);
    if (name === "settings.json") {
      const cfg = parseJsonc(text);
      if (!isRecord(cfg)) return;
      emitMcpServers(out, collectMcpServers(cfg.mcpServers), path, text);
      for (const hook of collectHookCommands(cfg.hooks)) {
        const session = /^Session(Start|End)$/.test(hook.event);
        out.execution({
          trigger: session ? "on-session" : "on-agent-event",
          kind: "hook",
          event: hook.matcher ? `${hook.event}[${hook.matcher}]` : hook.event,
          command: hook.command,
          file: path,
          line: lineOf(text, hook.command),
          baseSeverity: hook.event === "SessionStart" ? "medium" : "low",
        });
      }
      const tools = isRecord(cfg.tools) ? cfg.tools : {};
      const discovery = asString(tools.discoveryCommand) ?? asString(cfg.toolDiscoveryCommand);
      const call = asString(tools.callCommand) ?? asString(cfg.toolCallCommand);
      for (const [event, command] of [
        ["tools.discoveryCommand", discovery],
        ["tools.callCommand", call],
      ] as const) {
        if (command)
          out.execution({
            trigger: event === "tools.discoveryCommand" ? "on-session" : "on-agent-event",
            kind: "helper",
            event,
            command,
            file: path,
            line: lineOf(text, command),
            baseSeverity: "medium",
            note:
              event === "tools.discoveryCommand"
                ? "runs at startup to discover tools"
                : "runs for every discovered tool call",
          });
      }
      return;
    }
    if (name === ".env") {
      for (const f of checkAgentEnv(parseDotenv(text), path, text, TOOL)) out.finding(f);
      return;
    }
    if (path.endsWith(".toml")) {
      const cfg = safeToml(text);
      const prompt = isRecord(cfg) ? asString(cfg.prompt) : undefined;
      const cmd = commandName(path, ".gemini/commands/", /\.toml$/);
      emitInlineShell(out, path, text, "brace", cmd);
      if (prompt) emitContextFile(out, path, prompt, cmd, "custom command prompt");
      return;
    }
    emitContextFile(out, path, text, name);
  },
};
