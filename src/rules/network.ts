import type { CommandRule } from "../types.ts";
import { contactsNetwork, readsCredentials } from "./detect.ts";
import { isPipeToShell } from "./pipe-to-shell.ts";

const URL_RE = /\b(?:https?|ftp|wss?):\/\/[^\s"'`)]+/i;
const RAW_IP_URL =
  /\b(?:https?|ftp):\/\/\d{1,3}(?:\.\d{1,3}){3}|\b(?:nc|ncat|netcat|socat)\s+(?:-\S+\s+)*\d{1,3}(?:\.\d{1,3}){3}\b/i;

export { contactsNetwork };

export const remoteFetch: CommandRule = {
  id: "network-access",
  title: "Contacts the network",
  severity: "medium",
  description:
    "The command downloads or uploads data. That can fetch code that changes over time, or send local data somewhere else.",
  fix: "Check where the command connects and what it sends. Prefer pinned, checksummed downloads.",
  checkCommand(command, exec) {
    if (exec.kind === "mcp-server" && /^(?:https?|wss?):\/\//i.test(command)) return [];
    // Already reported, with more context, by pipe-to-shell / credential-access.
    if (isPipeToShell(command) || readsCredentials(command)) return [];
    if (!contactsNetwork(command)) return [];
    const url = URL_RE.exec(command)?.[0];
    const rawIp = RAW_IP_URL.test(command);
    const shown = url && url.length > 70 ? `${url.slice(0, 69)}…` : url;
    return [
      {
        message: `contacts the network${shown ? ` (${shown})` : ""}${rawIp ? " using a raw IP address" : ""}`,
        severity: rawIp ? "high" : undefined,
      },
    ];
  },
};
