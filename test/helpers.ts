import { scan } from "../src/scan.ts";
import { MemorySource } from "../src/source.ts";
import type { CommandRule, ExecutionPoint } from "../src/types.ts";

export function scanFiles(files: Record<string, string>, surfaces?: string[]) {
  return scan(new MemorySource(files), { surfaces });
}

export const fakeExec: ExecutionPoint = {
  id: "x",
  surface: "test",
  tool: "Test",
  trigger: "on-session",
  kind: "hook",
  file: "f",
  baseSeverity: "low",
};

export function hits(rule: CommandRule, command: string, exec: Partial<ExecutionPoint> = {}) {
  return rule.checkCommand(command, { ...fakeExec, ...exec });
}
