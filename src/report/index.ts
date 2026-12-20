import type { ScanReport, Severity } from "../types.ts";
import { renderJson } from "./json.ts";
import { renderText } from "./text.ts";

export const FORMATS = ["text", "json"] as const;
export type Format = (typeof FORMATS)[number];

export interface RenderOptions {
  color: boolean;
  onlyFindings?: boolean;
  failOn?: Severity | "none";
}

export function render(report: ScanReport, format: Format, opts: RenderOptions): string {
  switch (format) {
    case "json":
      return renderJson(report);
    default:
      return renderText(report, opts);
  }
}
