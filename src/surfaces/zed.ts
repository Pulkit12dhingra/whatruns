import type { Surface } from "../types.ts";
import { collectMcpServers, emitMcpServers } from "../util/agent.ts";
import { asString, asStringArray, isRecord, joinCommand, lineOfKey, parseJsonc } from "../util/parse.ts";

export const zed: Surface = {
  id: "zed",
  tool: "Zed",
  description: "Project context servers (MCP) and language-server binary overrides in .zed/settings.json.",
  patterns: ["**/.zed/settings.json"],
  scanFile({ path, text }, out) {
    const cfg = parseJsonc(text);
    if (!isRecord(cfg)) return;
    emitMcpServers(out, collectMcpServers(cfg.context_servers), path, text);
    if (isRecord(cfg.lsp)) {
      for (const [server, def] of Object.entries(cfg.lsp)) {
        if (!isRecord(def) || !isRecord(def.binary)) continue;
        const bin = asString(def.binary.path);
        if (!bin) continue;
        const command = joinCommand(bin, asStringArray(def.binary.arguments));
        const line = lineOfKey(text, server);
        const executionId = out.execution({
          trigger: "on-open",
          kind: "helper",
          event: `lsp:${server}`,
          command,
          file: path,
          line,
          baseSeverity: "low",
          note: "Zed launches this language server binary when a matching file is opened",
        });
        out.finding({
          ruleId: "executable-path-setting",
          severity: "medium",
          message: `lsp.${server}.binary.path points at a repository-controlled executable`,
          file: path,
          line,
          executionId,
        });
      }
    }
  },
};
