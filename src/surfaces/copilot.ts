import type { Surface } from "../types.ts";
import { collectHookCommands } from "../util/agent.ts";
import { asString, basename, isRecord, lineOf, parseJsonc, parseYaml } from "../util/parse.ts";
import { emitContextFile } from "./common.ts";

export const copilot: Surface = {
  id: "copilot",
  tool: "GitHub Copilot",
  description:
    "Coding-agent setup steps (copilot-setup-steps.yml), agent hooks (.github/hooks/*.json), and instruction/prompt/agent files under .github.",
  patterns: [
    ".github/workflows/copilot-setup-steps.{yml,yaml}",
    ".github/hooks/*.json",
    ".github/copilot-instructions.md",
    ".github/instructions/**/*.instructions.md",
    ".github/prompts/**/*.prompt.md",
    ".github/agents/**/*.md",
    ".github/chatmodes/**/*.chatmode.md",
  ],
  scanFile({ path, text }, out) {
    const name = basename(path);
    if (/^copilot-setup-steps\.ya?ml$/.test(name)) {
      const wf = parseYaml(text);
      if (!isRecord(wf) || !isRecord(wf.jobs)) return;
      for (const job of Object.values(wf.jobs)) {
        if (!isRecord(job) || !Array.isArray(job.steps)) continue;
        for (const step of job.steps) {
          if (!isRecord(step)) continue;
          const run = asString(step.run);
          const uses = asString(step.uses);
          const command = run ?? (uses ? `uses: ${uses}` : undefined);
          if (!command) continue;
          out.execution({
            trigger: "on-session",
            kind: "lifecycle",
            event: `setup-step${asString(step.name) ? `:${asString(step.name)}` : ""}`,
            command,
            file: path,
            line: lineOf(text, run ? (run.split("\n")[0] ?? run) : uses),
            baseSeverity: "low",
            note: "runs in the Copilot coding agent's environment before it starts working",
          });
        }
      }
      return;
    }
    if (path.startsWith(".github/hooks/")) {
      const cfg = parseJsonc(text);
      if (!isRecord(cfg)) return;
      for (const hook of collectHookCommands(cfg.hooks)) {
        const session = /^session(Start|End)$/i.test(hook.event);
        out.execution({
          trigger: session ? "on-session" : "on-agent-event",
          kind: "hook",
          event: hook.event,
          command: hook.command,
          file: path,
          line: lineOf(text, hook.command),
          baseSeverity: /^sessionStart$/i.test(hook.event) ? "medium" : "low",
        });
      }
      return;
    }
    emitContextFile(out, path, text, name);
  },
};
