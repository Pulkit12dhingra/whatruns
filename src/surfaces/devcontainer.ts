import type { Surface } from "../types.ts";
import { asString, asStringArray, isRecord, joinCommand, lineOf, lineOfKey, parseJsonc } from "../util/parse.ts";

const LIFECYCLE = [
  "initializeCommand",
  "onCreateCommand",
  "updateContentCommand",
  "postCreateCommand",
  "postStartCommand",
  "postAttachCommand",
] as const;

/** Lifecycle values may be a string, an argv array, or an object of named commands. */
export function lifecycleCommands(value: unknown): Array<{ name?: string; command: string }> {
  if (typeof value === "string") return value.trim() ? [{ command: value }] : [];
  if (Array.isArray(value)) {
    const argv = asStringArray(value);
    return argv.length ? [{ command: joinCommand(argv[0] ?? "", argv.slice(1)) }] : [];
  }
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([name, v]) => lifecycleCommands(v).map((c) => ({ ...c, name })));
  }
  return [];
}

const DANGEROUS_RUN_ARGS = /^--(?:privileged|pid=host|network=host|net=host|cap-add=(?:ALL|SYS_ADMIN))$/;
const DANGEROUS_MOUNT = /docker\.sock|source=\/(?:,|$)|\$\{localEnv:(?:HOME|USERPROFILE)\}(?:,|$|\/\.ssh|\/\.aws)/;

export const devcontainer: Surface = {
  id: "devcontainer",
  tool: "Dev Containers",
  description:
    "Lifecycle commands in devcontainer.json (initializeCommand runs on the host), plus privileged containers and host mounts.",
  patterns: [".devcontainer.json", ".devcontainer/devcontainer.json", ".devcontainer/*/devcontainer.json"],
  scanFile({ path, text }, out) {
    const cfg = parseJsonc(text);
    if (!isRecord(cfg)) return;
    for (const event of LIFECYCLE) {
      const keyLine = lineOfKey(text, event) ?? 1;
      for (const { name, command } of lifecycleCommands(cfg[event])) {
        const host = event === "initializeCommand";
        out.execution({
          trigger: "on-container",
          kind: "lifecycle",
          event: name ? `${event}.${name}` : event,
          command,
          file: path,
          line: name ? (lineOf(text, `"${name}"`, keyLine) ?? keyLine) : keyLine,
          baseSeverity: host ? "medium" : "low",
          note: host ? "runs on your HOST machine, outside the container" : "runs inside the dev container",
        });
      }
    }

    const reasons: string[] = [];
    if (cfg.privileged === true) reasons.push('"privileged": true');
    for (const arg of asStringArray(cfg.runArgs)) if (DANGEROUS_RUN_ARGS.test(arg)) reasons.push(`runArgs ${arg}`);
    for (const m of Array.isArray(cfg.mounts) ? cfg.mounts : []) {
      const s = typeof m === "string" ? m : isRecord(m) ? `source=${asString(m.source) ?? ""}` : "";
      if (DANGEROUS_MOUNT.test(s)) reasons.push(`mount ${s}`);
    }
    for (const r of reasons) {
      out.finding({
        ruleId: "privileged-container",
        severity: "high",
        message: `dev container weakens isolation from the host: ${r}`,
        file: path,
        line: lineOf(text, r.replace(/^runArgs |^mount /, "").split(",")[0]) ?? lineOfKey(text, "runArgs"),
      });
    }
  },
};
