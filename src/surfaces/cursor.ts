import type { Surface } from "../types.ts";
import { collectHookCommands, collectMcpServers, emitMcpServers } from "../util/agent.ts";
import { asString, basename, isRecord, lineOf, parseJsonc } from "../util/parse.ts";
import { emitContextFile } from "./common.ts";

export const cursor: Surface = {
  id: "cursor",
  tool: "Cursor",
  description:
    "Project MCP servers (.cursor/mcp.json), agent hooks (.cursor/hooks.json), background-agent environment (.cursor/environment.json) and rules.",
  patterns: [
    ".cursor/mcp.json",
    ".cursor/hooks.json",
    ".cursor/environment.json",
    "**/.cursor/rules/**/*.{mdc,md}",
    "**/.cursorrules",
  ],
  scanFile({ path, text }, out) {
    const name = basename(path);
    if (name === "mcp.json") {
      const cfg = parseJsonc(text);
      if (isRecord(cfg)) emitMcpServers(out, collectMcpServers(cfg.mcpServers), path, text);
      return;
    }
    if (name === "hooks.json") {
      const cfg = parseJsonc(text);
      if (!isRecord(cfg)) return;
      for (const hook of collectHookCommands(cfg.hooks)) {
        out.execution({
          trigger: "on-agent-event",
          kind: "hook",
          event: hook.event,
          command: hook.command,
          file: path,
          line: lineOf(text, hook.command),
          baseSeverity: "low",
        });
      }
      return;
    }
    if (name === "environment.json") {
      const cfg = parseJsonc(text);
      if (!isRecord(cfg)) return;
      for (const key of ["install", "start"] as const) {
        const command = asString(cfg[key]);
        if (command)
          out.execution({
            trigger: "on-session",
            kind: "lifecycle",
            event: `background-agent:${key}`,
            command,
            file: path,
            line: lineOf(text, command),
            baseSeverity: "low",
            note: "runs in the Cursor background-agent machine, which has your repository credentials",
          });
      }
      if (Array.isArray(cfg.terminals)) {
        for (const t of cfg.terminals) {
          const command = isRecord(t) ? asString(t.command) : undefined;
          if (command)
            out.execution({
              trigger: "on-session",
              kind: "lifecycle",
              event: `background-agent:terminal${isRecord(t) && asString(t.name) ? `:${asString(t.name)}` : ""}`,
              command,
              file: path,
              line: lineOf(text, command),
              baseSeverity: "low",
            });
        }
      }
      return;
    }
    emitContextFile(out, path, text, name === ".cursorrules" ? ".cursorrules" : `rule:${name}`);
  },
};
