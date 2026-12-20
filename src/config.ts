import picomatch from "picomatch";
import type { FileSource } from "./source.ts";
import { type Finding, isSeverity, type Severity } from "./types.ts";
import { asString, isRecord, parseJsonc, parseYaml } from "./util/parse.ts";

export interface IgnoreEntry {
  rule?: string;
  path?: string;
  reason?: string;
}

export interface WhatrunsConfig {
  /** File the config was loaded from. */
  file?: string;
  failOn?: Severity | "none";
  surfaces?: string[];
  ignore: IgnoreEntry[];
  severity: Record<string, Severity>;
}

export const CONFIG_FILES = [".whatruns.yml", ".whatruns.yaml", ".whatruns.json"];

export function emptyConfig(): WhatrunsConfig {
  return { ignore: [], severity: {} };
}

export class ConfigError extends Error {}

export function parseConfig(text: string, file: string): WhatrunsConfig {
  const raw = file.endsWith(".json") ? parseJsonc(text) : parseYaml(text);
  if (raw == null) return { ...emptyConfig(), file };
  if (!isRecord(raw)) throw new ConfigError(`${file}: expected a mapping at the top level`);
  const cfg: WhatrunsConfig = { ...emptyConfig(), file };

  if (raw.failOn !== undefined) {
    const v = asString(raw.failOn);
    if (v !== "none" && !isSeverity(v)) throw new ConfigError(`${file}: failOn must be a severity or "none"`);
    cfg.failOn = v;
  }
  if (raw.surfaces !== undefined) {
    if (!Array.isArray(raw.surfaces)) throw new ConfigError(`${file}: surfaces must be a list`);
    cfg.surfaces = raw.surfaces.map(String);
  }
  if (raw.ignore !== undefined) {
    if (!Array.isArray(raw.ignore)) throw new ConfigError(`${file}: ignore must be a list`);
    for (const entry of raw.ignore) {
      if (!isRecord(entry)) throw new ConfigError(`${file}: each ignore entry must be a mapping`);
      const rule = asString(entry.rule);
      const path = asString(entry.path);
      if (!rule && !path) throw new ConfigError(`${file}: ignore entries need a rule, a path, or both`);
      cfg.ignore.push({ rule, path, reason: asString(entry.reason) });
    }
  }
  if (raw.severity !== undefined) {
    if (!isRecord(raw.severity)) throw new ConfigError(`${file}: severity must be a mapping of rule id to severity`);
    for (const [rule, sev] of Object.entries(raw.severity)) {
      if (!isSeverity(sev))
        throw new ConfigError(`${file}: severity.${rule} must be one of info|low|medium|high|critical`);
      cfg.severity[rule] = sev;
    }
  }
  return cfg;
}

/** Load the repository config from a source (so `diff` can read it from the base ref). */
export function loadConfig(source: FileSource): WhatrunsConfig {
  for (const file of CONFIG_FILES) {
    const text = source.read(file);
    if (text !== undefined) return parseConfig(text, file);
  }
  return emptyConfig();
}

/** Returns the matching ignore entry, if the finding is suppressed. */
export function matchIgnore(cfg: WhatrunsConfig, finding: Finding): IgnoreEntry | undefined {
  return cfg.ignore.find((e) => {
    if (e.rule && e.rule !== finding.ruleId) return false;
    if (e.path && !picomatch.isMatch(finding.file, e.path, { dot: true })) return false;
    return true;
  });
}
