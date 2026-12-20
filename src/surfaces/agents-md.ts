import type { Surface } from "../types.ts";
import { basename } from "../util/parse.ts";
import { emitContextFile } from "./common.ts";

export const agentsMd: Surface = {
  id: "agents-md",
  tool: "AGENTS.md",
  description: "AGENTS.md files, read as instructions by Codex, Cursor, Copilot, Gemini CLI, Zed, Jules and others.",
  patterns: ["**/AGENTS.md", "**/AGENTS.override.md"],
  scanFile({ path, text }, out) {
    emitContextFile(out, path, text, basename(path));
  },
};
