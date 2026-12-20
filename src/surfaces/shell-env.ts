import type { Surface } from "../types.ts";
import { asString, basename, isRecord, lineOf, safeToml } from "../util/parse.ts";

const MISE_HOOKS = ["enter", "leave", "cd", "preinstall", "postinstall"];

export const shellEnv: Surface = {
  id: "shell-env",
  tool: "direnv / mise",
  description: "Scripts that run when your shell enters the directory: direnv .envrc and mise hooks / env sources.",
  patterns: ["**/.envrc", "{mise,.mise,mise.local,.mise.local}.toml", ".config/mise.toml", ".config/mise/config.toml"],
  scanFile({ path, text }, out) {
    if (basename(path) === ".envrc") {
      const body = text
        .split(/\r?\n/)
        .filter((l) => l.trim() && !l.trim().startsWith("#"))
        .join("\n");
      if (!body) return;
      out.execution({
        trigger: "on-enter",
        kind: "script",
        event: "direnv",
        command: body,
        file: path,
        line: 1,
        baseSeverity: "low",
        note: "runs every time you cd into the directory, after `direnv allow`",
      });
      return;
    }
    const cfg = safeToml(text);
    if (!isRecord(cfg)) return;
    if (isRecord(cfg.hooks)) {
      for (const hook of MISE_HOOKS) {
        const v = cfg.hooks[hook];
        const commands =
          typeof v === "string"
            ? [v]
            : Array.isArray(v)
              ? v.filter((x) => typeof x === "string")
              : isRecord(v) && asString(v.script)
                ? [asString(v.script) as string]
                : [];
        for (const command of commands) {
          out.execution({
            trigger: hook.endsWith("install") ? "on-install" : "on-enter",
            kind: "script",
            event: `mise hooks.${hook}`,
            command,
            file: path,
            line: lineOf(text, command),
            baseSeverity: "low",
            note: "runs after `mise trust`",
          });
        }
      }
    }
    if (isRecord(cfg.env) && isRecord(cfg.env._)) {
      const src = cfg.env._.source;
      const sources =
        typeof src === "string" ? [src] : Array.isArray(src) ? src.filter((x) => typeof x === "string") : [];
      for (const s of sources) {
        out.execution({
          trigger: "on-enter",
          kind: "script",
          event: "mise env._.source",
          command: `source ${s}`,
          file: path,
          line: lineOf(text, s),
          baseSeverity: "low",
          note: "mise sources this script to build the environment",
        });
      }
    }
  },
};
