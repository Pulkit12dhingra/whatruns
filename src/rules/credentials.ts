import type { CommandRule } from "../types.ts";
import { contactsNetwork, readsCredentialFiles, readsSecretEnv } from "./detect.ts";

export const credentialAccess: CommandRule = {
  id: "credential-access",
  title: "Reads credentials or secrets",
  severity: "high",
  description:
    "The command reads SSH keys, cloud or registry credentials, agent auth files, or dumps environment variables that usually hold tokens.",
  fix: "Repository automation should never need your personal credentials. Remove the access or justify it in review.",
  checkCommand(command) {
    const files = readsCredentialFiles(command);
    if (!files && !readsSecretEnv(command)) return [];
    const what = files ? "reads credential files" : "reads secret-bearing environment variables";
    if (contactsNetwork(command)) {
      return [{ message: `${what} and contacts the network (possible exfiltration)`, severity: "critical" }];
    }
    return [{ message: what }];
  },
};
