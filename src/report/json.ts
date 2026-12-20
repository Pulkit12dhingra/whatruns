import type { ScanReport } from "../types.ts";

/** Stable machine-readable output. `schemaVersion` changes only on breaking changes. */
export function renderJson(report: ScanReport): string {
  return `${JSON.stringify(report, null, 2)}\n`;
}
