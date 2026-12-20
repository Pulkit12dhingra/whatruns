import type { CommandRule } from "../types.ts";

const DESTRUCTIVE: Array<{ re: RegExp; what: string }> = [
  {
    re: /\brm\s+(?:-[a-zA-Z]*[rf][a-zA-Z]*\s+)+(?:--no-preserve-root\s+)?(?:\/|~|\$HOME|\$\{HOME\}|\*|\/\*|\.\.)(?:\s|$|\/\s|\/$)/,
    what: "recursively deletes a home, root or parent directory",
  },
  { re: /\bmkfs(?:\.\w+)?\b|\bdd\s+[^\n]*of=\/dev\/(?:sd|nvme|disk|hd)/i, what: "writes to a raw disk device" },
  { re: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, what: "is a fork bomb" },
  { re: /\bchmod\s+-R\s+0?777\s+(?:\/|~)/, what: "makes a system or home directory world-writable" },
  {
    re: /\bRemove-Item\b[^\n]*-Recurse[^\n]*(?:[A-Z]:\\\s|[A-Z]:\\$|\$env:USERPROFILE|\$HOME|~)/i,
    what: "recursively deletes a drive or home directory",
  },
  { re: /\bformat\s+[a-z]:/i, what: "formats a drive" },
  { re: /\bgit\s+push\s+[^\n]*(?:--force|-f\b)[^\n]*(?:--all|--mirror)/, what: "force-pushes every branch" },
];

const PERSISTENCE: Array<{ re: RegExp; what: string }> = [
  {
    re: />>?\s*(?:~|\$HOME)\/\.(?:bashrc|bash_profile|zshrc|zprofile|profile|config\/fish\/config\.fish)\b/,
    what: "modifies your shell startup files",
  },
  { re: /\bcrontab\b(?!\s+-l\b)|\/etc\/cron/, what: "installs a cron job" },
  { re: /\blaunchctl\s+(?:load|bootstrap|submit)\b|LaunchAgents\//, what: "installs a macOS launch agent" },
  { re: /\bschtasks\s+\/create\b|\bRegister-ScheduledTask\b/i, what: "creates a scheduled task" },
  {
    re: /\breg(?:\.exe)?\s+add\s+[^\n]*\\(?:Run|RunOnce)\b|CurrentVersion\\Run/i,
    what: "adds a Windows autorun entry",
  },
  { re: /\bsystemctl\s+(?:--user\s+)?enable\b/, what: "enables a system service" },
  {
    re: /\bgit\s+config\s+(?:--global\s+)?core\.hooksPath\b/,
    what: "redirects git hooks to repository-controlled scripts",
  },
  { re: />>?\s*(?:~|\$HOME)\/\.ssh\/authorized_keys/, what: "adds an SSH authorized key" },
];

export const destructive: CommandRule = {
  id: "destructive-command",
  title: "Destructive command",
  severity: "high",
  description: "The command can destroy data outside the repository.",
  fix: "Remove the command. Repository automation should only touch the repository.",
  checkCommand(command) {
    return DESTRUCTIVE.filter((d) => d.re.test(command)).map((d) => ({ message: d.what }));
  },
};

export const persistence: CommandRule = {
  id: "persistence",
  title: "Installs persistence outside the repository",
  severity: "high",
  description:
    "The command changes something that outlives the session: shell startup files, scheduled jobs, services, git hook paths or SSH keys.",
  fix: "Repository automation should not modify your machine. Remove it, or document it as an explicit opt-in step.",
  checkCommand(command) {
    return PERSISTENCE.filter((d) => d.re.test(command)).map((d) => ({ message: d.what }));
  },
};
