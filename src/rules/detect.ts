/** Shared detection predicates used by several rules. */

const NET_TOOLS =
  /(?:^|[\s;&|(`'"])(curl|wget|nc|ncat|netcat|socat|telnet|ftp|scp|rsync|iwr|irm|invoke-webrequest|invoke-restmethod|bitsadmin|certutil(?=[^\n]*-urlcache)|source_url|fetchurl)(?=$|[\s;&|)`'"])/i;
const NET_APIS =
  /\b(?:new-object\s+(?:system\.)?net\.webclient|urllib\.request|requests\.(?:get|post)|fetch\s*\(|https?\.get\s*\(|\/dev\/tcp\/)/i;

export function contactsNetwork(command: string): boolean {
  return NET_TOOLS.test(command) || NET_APIS.test(command);
}

const SENSITIVE_FILES = [
  /~\/\.ssh\b|\$HOME\/\.ssh\b|\bid_(?:rsa|ed25519|ecdsa|dsa)\b/i,
  /\.aws\/(?:credentials|config)\b/i,
  /\.config\/gh\/hosts\.ya?ml|\.git-credentials\b|\.netrc\b|\.npmrc\b|\.pypirc\b|\.docker\/config\.json/i,
  /\.kube\/config\b|\.config\/gcloud\b|application_default_credentials\.json/i,
  /\.claude\.json\b|\.claude\/\.credentials|\.codex\/auth\.json|\.config\/github-copilot/i,
  /\bsecurity\s+find-(?:generic|internet)-password\b|\bkeychain\b/i,
  /\/etc\/(?:passwd|shadow)\b/i,
  /Login\s+Data|Cookies\.sqlite|\bkey4\.db\b/i,
];

const ENV_DUMP =
  /(?:^|[\s;&|(])(?:printenv|env|set|export\s+-p)\s*(?:$|[|>;&)])|\$\{?(?:[A-Z0-9_]*(?:TOKEN|SECRET|API_KEY|PASSWORD|PASSWD|CREDENTIALS?))\}?|Get-ChildItem\s+env:|\[Environment\]::GetEnvironmentVariables/;

export function readsCredentialFiles(command: string): boolean {
  return SENSITIVE_FILES.some((re) => re.test(command));
}

export function readsSecretEnv(command: string): boolean {
  return ENV_DUMP.test(command);
}

export function readsCredentials(command: string): boolean {
  return readsCredentialFiles(command) || readsSecretEnv(command);
}
