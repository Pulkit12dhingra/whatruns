import type { Surface, SurfaceEmitter, TreeContext } from "../types.ts";
import { asString, basename, dirname, isRecord, lineOf, parseYaml } from "../util/parse.ts";

/** Hook names git (and husky/lefthook) recognise. */
export const GIT_HOOKS = new Set([
  "applypatch-msg",
  "pre-applypatch",
  "post-applypatch",
  "pre-commit",
  "pre-merge-commit",
  "prepare-commit-msg",
  "commit-msg",
  "post-commit",
  "pre-rebase",
  "post-checkout",
  "post-merge",
  "pre-push",
  "pre-receive",
  "update",
  "post-receive",
  "post-update",
  "reference-transaction",
  "push-to-checkout",
  "pre-auto-gc",
  "post-rewrite",
  "sendemail-validate",
  "fsmonitor-watchman",
  "post-index-change",
]);

function scriptBody(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith("#"))
    .join("\n");
}

function scanLefthook(text: string, file: string, out: SurfaceEmitter): void {
  const cfg = parseYaml(text);
  if (!isRecord(cfg)) return;
  for (const [hook, def] of Object.entries(cfg)) {
    if (!GIT_HOOKS.has(hook) || !isRecord(def)) continue;
    for (const group of ["commands", "scripts", "jobs"] as const) {
      const entries = def[group];
      const list = Array.isArray(entries)
        ? entries.map((e, i) => [isRecord(e) ? (asString(e.name) ?? String(i)) : String(i), e] as const)
        : isRecord(entries)
          ? Object.entries(entries)
          : [];
      for (const [name, entry] of list) {
        if (!isRecord(entry)) continue;
        const command = asString(entry.run) ?? (group === "scripts" ? `script ${name}` : undefined);
        if (!command) continue;
        out.execution({
          trigger: "on-git",
          kind: "git-hook",
          event: `${hook}:${name}`,
          command,
          file,
          line: lineOf(text, asString(entry.run) ?? name),
          baseSeverity: "low",
          note: "runs on git operations once `lefthook install` has run",
        });
      }
    }
  }
}

function scanPreCommit(text: string, file: string, out: SurfaceEmitter): void {
  const cfg = parseYaml(text);
  if (!isRecord(cfg) || !Array.isArray(cfg.repos)) return;
  for (const repo of cfg.repos) {
    if (!isRecord(repo) || !Array.isArray(repo.hooks)) continue;
    const url = asString(repo.repo) ?? "";
    for (const hook of repo.hooks) {
      if (!isRecord(hook)) continue;
      const id = asString(hook.id) ?? "hook";
      if (url === "local") {
        const entry = asString(hook.entry);
        if (!entry) continue;
        out.execution({
          trigger: "on-git",
          kind: "git-hook",
          event: `pre-commit:${id}`,
          command: entry,
          file,
          line: lineOf(text, entry),
          baseSeverity: "low",
          note: "runs on commit once `pre-commit install` has run",
        });
      } else if (url && url !== "meta") {
        const rev = asString(repo.rev) ?? "";
        out.execution({
          trigger: "on-git",
          kind: "git-hook",
          event: `pre-commit:${id}`,
          command: `${id} from ${url}${rev ? `@${rev}` : ""}`,
          file,
          line: lineOf(text, `id: ${id}`) ?? lineOf(text, url),
          baseSeverity: /^[0-9a-f]{40}$/.test(rev) ? "info" : "low",
          note: /^[0-9a-f]{40}$/.test(rev)
            ? "third-party hook pinned to a commit"
            : "third-party hook pinned to a mutable tag; `pre-commit autoupdate --freeze` pins commits",
        });
      }
    }
  }
}

function scanGitmodules(text: string, file: string, out: SurfaceEmitter): void {
  for (const m of text.matchAll(/^\s*url\s*=\s*(.+)$/gm)) {
    const url = (m[1] ?? "").trim();
    if (/^ext::/i.test(url) || /^-/.test(url)) {
      out.execution({
        trigger: "on-git",
        kind: "script",
        event: "submodule url",
        command: url.replace(/^ext::/i, ""),
        file,
        line: lineOf(text, url),
        baseSeverity: "high",
        note: "an ext:: or option-like submodule URL executes a command when the submodule is fetched",
      });
    }
  }
}

function declaredSubmodules(tree: TreeContext): Set<string> {
  const text = tree.read(".gitmodules");
  const paths = new Set<string>();
  if (!text) return paths;
  for (const m of text.matchAll(/^\s*path\s*=\s*(.+)$/gm)) paths.add((m[1] ?? "").trim().replace(/\/$/, ""));
  return paths;
}

function scanEmbeddedRepos(tree: TreeContext, out: SurfaceEmitter): void {
  const submodules = declaredSubmodules(tree);
  const all = new Set(tree.paths);
  const reported = new Set<string>();
  for (const p of tree.paths) {
    // Nested `.git` directory (marker emitted by the walker) or a `.git` gitfile.
    if (basename(p) === ".git" && p !== ".git") {
      const dir = dirname(p);
      if (submodules.has(dir) || reported.has(dir)) continue;
      reported.add(dir);
      out.finding({
        ruleId: "nested-git-repo",
        severity: "high",
        message: `${dir}/ contains its own .git: tools that open this folder may run its hooks and honour its config`,
        file: p,
      });
    }
    // Bare repository committed as plain files: HEAD + config + objects/ + refs/.
    if (basename(p) === "HEAD") {
      const dir = dirname(p);
      const prefix = dir ? `${dir}/` : "";
      if (!dir || reported.has(dir) || basename(dir) === ".git") continue;
      const hasConfig = all.has(`${prefix}config`);
      const hasObjects = tree.paths.some((x) => x.startsWith(`${prefix}objects/`));
      const hasRefs = tree.paths.some((x) => x.startsWith(`${prefix}refs/`)) || all.has(`${prefix}packed-refs`);
      if (hasConfig && (hasObjects || hasRefs)) {
        reported.add(dir);
        const hooks = tree.paths.filter((x) => x.startsWith(`${prefix}hooks/`) && GIT_HOOKS.has(basename(x)));
        out.finding({
          ruleId: "nested-git-repo",
          severity:
            hooks.length || /fsmonitor|sshCommand|hooksPath|pager|editor/i.test(tree.read(`${prefix}config`) ?? "")
              ? "critical"
              : "high",
          message: `${dir}/ is an embedded bare git repository${hooks.length ? ` with ${hooks.length} hook(s)` : ""}; git commands run inside it would use its config`,
          file: `${prefix}config`,
        });
      }
    }
  }
}

export const git: Surface = {
  id: "git",
  tool: "Git",
  description:
    "Husky, lefthook and pre-commit hooks, .githooks, unusual submodule URLs, and embedded (nested or bare) git repositories.",
  patterns: [
    ".husky/*",
    ".githooks/*",
    "{lefthook,.lefthook,lefthook-local,.lefthook-local}.{yml,yaml}",
    ".pre-commit-config.{yaml,yml}",
    ".gitmodules",
  ],
  scanFile({ path, text }, out) {
    const name = basename(path);
    if (path.startsWith(".husky/") || path.startsWith(".githooks/")) {
      if (!GIT_HOOKS.has(name)) return;
      const body = scriptBody(text);
      if (!body) return;
      const husky = path.startsWith(".husky/");
      out.execution({
        trigger: "on-git",
        kind: "git-hook",
        event: name,
        command: body,
        file: path,
        line: 1,
        baseSeverity: "low",
        note: husky
          ? "husky installs this hook when you run your package manager's install"
          : "active once core.hooksPath points here (often set by an install script)",
      });
      return;
    }
    if (name.includes("lefthook")) scanLefthook(text, path, out);
    else if (name.startsWith(".pre-commit-config")) scanPreCommit(text, path, out);
    else if (name === ".gitmodules") scanGitmodules(text, path, out);
  },
  scanTree(tree, out) {
    scanEmbeddedRepos(tree, out);
  },
};
