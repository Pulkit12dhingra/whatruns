import type { Surface } from "../types.ts";
import { collectHookCommands } from "../util/agent.ts";
import { basename, isRecord, lineOf, parseJsonc } from "../util/parse.ts";
import { emitContextFile } from "./common.ts";

export const windsurf: Surface = {
  id: "windsurf",
  tool: "Windsurf",
  description: "Cascade hooks (.windsurf/hooks.json), rules and workflows.",
  patterns: [".windsurf/hooks.json", "**/.windsurf/rules/**/*.md", ".windsurf/workflows/**/*.md", "**/.windsurfrules"],
  scanFile({ path, text }, out) {
    const name = basename(path);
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
    const event = path.includes("/workflows/")
      ? `workflow:${name.replace(/\.md$/, "")}`
      : name === ".windsurfrules"
        ? ".windsurfrules"
        : `rule:${name}`;
    emitContextFile(out, path, text, event);
  },
};
