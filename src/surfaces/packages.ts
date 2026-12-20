import type { Surface } from "../types.ts";
import { asString, basename, isRecord, lineOf, lineOfKey, safeToml } from "../util/parse.ts";

/** npm/pnpm/yarn/bun lifecycle scripts that run on `install` in the project itself. */
export const INSTALL_SCRIPTS = ["preinstall", "install", "postinstall", "preprepare", "prepare", "postprepare"];

export const packages: Surface = {
  id: "packages",
  tool: "Package managers",
  description: "Install-time lifecycle scripts in package.json, setup.py, and in-tree Python build backends.",
  patterns: ["**/package.json", "**/setup.py", "**/pyproject.toml"],
  scanFile({ path, text }, out) {
    const name = basename(path);
    if (name === "package.json") {
      let pkg: unknown;
      try {
        pkg = JSON.parse(text);
      } catch {
        return;
      }
      if (!isRecord(pkg) || !isRecord(pkg.scripts)) return;
      for (const script of INSTALL_SCRIPTS) {
        const command = asString(pkg.scripts[script]);
        if (!command) continue;
        out.execution({
          trigger: "on-install",
          kind: "script",
          event: `npm ${script}`,
          command,
          file: path,
          line: lineOf(text, `"${script}"`),
          baseSeverity: "low",
          note: "runs when you install dependencies in this project",
        });
      }
      return;
    }
    if (name === "setup.py") {
      out.execution({
        trigger: "on-install",
        kind: "script",
        event: "setup.py",
        command: `python ${path}`,
        file: path,
        line: 1,
        baseSeverity: "info",
        note: "pip executes setup.py when installing or building this package",
      });
      return;
    }
    const cfg = safeToml(text);
    if (!isRecord(cfg) || !isRecord(cfg["build-system"])) return;
    const bs = cfg["build-system"];
    const backendPath = bs["backend-path"];
    const backend = asString(bs["build-backend"]);
    if (Array.isArray(backendPath) && backendPath.length && backend) {
      out.execution({
        trigger: "on-install",
        kind: "script",
        event: "build-backend",
        command: `python -c "import ${backend}" (from ${backendPath.join(", ")})`,
        file: path,
        line: lineOfKey(text, "backend-path"),
        baseSeverity: "low",
        note: "pip imports this in-tree build backend when installing",
      });
    }
  },
};
