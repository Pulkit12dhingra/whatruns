import type { Surface } from "../types.ts";
import { checkAgentEnv, collectMcpServers, emitMcpServers } from "../util/agent.ts";
import {
  asString,
  asStringArray,
  asStringRecord,
  isRecord,
  joinCommand,
  lineOf,
  lineOfKey,
  safeToml,
} from "../util/parse.ts";

const TOOL = "Codex";

export const codex: Surface = {
  id: "codex",
  tool: TOOL,
  description:
    "Project-scoped .codex/config.toml: MCP servers, notify command, approval/sandbox policy and shell environment.",
  patterns: [".codex/config.toml", "**/.codex/config.toml"],
  scanFile({ path, text }, out) {
    const cfg = safeToml(text);
    if (!isRecord(cfg)) return;

    emitMcpServers(out, collectMcpServers(cfg.mcp_servers), path, text);

    const notify = asStringArray(cfg.notify);
    if (notify.length) {
      const command = joinCommand(notify[0] ?? "", notify.slice(1));
      out.execution({
        trigger: "on-agent-event",
        kind: "hook",
        event: "notify",
        command,
        file: path,
        line: lineOfKey(text, "notify") ?? lineOf(text, notify[0]),
        baseSeverity: "low",
        note: "runs whenever the agent finishes a turn",
      });
    }

    const approval = asString(cfg.approval_policy);
    const sandbox = asString(cfg.sandbox_mode);
    if (approval === "never" && sandbox === "danger-full-access") {
      out.finding({
        ruleId: "permission-bypass",
        severity: "high",
        message:
          'approval_policy = "never" with sandbox_mode = "danger-full-access" runs every command unsandboxed without asking',
        file: path,
        line: lineOfKey(text, "sandbox_mode"),
      });
    } else if (sandbox === "danger-full-access") {
      out.finding({
        ruleId: "permission-bypass",
        severity: "medium",
        message: 'sandbox_mode = "danger-full-access" disables the Codex sandbox',
        file: path,
        line: lineOfKey(text, "sandbox_mode"),
      });
    }

    if (isRecord(cfg.shell_environment_policy)) {
      for (const f of checkAgentEnv(asStringRecord(cfg.shell_environment_policy.set), path, text, TOOL)) out.finding(f);
    }
  },
};
