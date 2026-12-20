import type { SurfaceEmitter } from "../types.ts";
import { lineAt } from "../util/parse.ts";

/** Register an instruction file that is loaded into an agent's context. */
export function emitContextFile(
  out: SurfaceEmitter,
  file: string,
  text: string,
  event = "instructions",
  note?: string,
): string {
  const id = out.execution({
    trigger: "in-context",
    kind: "context",
    event,
    file,
    line: 1,
    baseSeverity: "info",
    note,
  });
  out.context({ file, text, executionId: id });
  return id;
}

/**
 * Inline shell commands in agent command/prompt files. Claude Code runs
 * !`cmd` before the prompt is sent; Gemini CLI runs !{cmd}.
 */
export function emitInlineShell(
  out: SurfaceEmitter,
  file: string,
  text: string,
  syntax: "backtick" | "brace",
  event: string,
): void {
  const re = syntax === "backtick" ? /!`([^`\n]+)`/g : /!\{([^}]+)\}/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const command = (m[1] ?? "").trim();
    if (!command) continue;
    out.execution({
      trigger: "on-command",
      kind: "agent-command",
      event,
      command,
      file,
      line: lineAt(text, m.index),
      baseSeverity: "low",
      note: "runs when you invoke this command; output is inserted into the prompt",
    });
  }
}

/** `.claude/commands/git/commit.md` -> `/git:commit` */
export function commandName(file: string, rootDir: string, ext: RegExp): string {
  const rel = file.slice(file.indexOf(rootDir) + rootDir.length).replace(ext, "");
  return `/${rel.split("/").filter(Boolean).join(":")}`;
}
