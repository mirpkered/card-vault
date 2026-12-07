import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();
const TEXT_EXTENSIONS = new Set([
  '.cjs', '.css', '.html', '.js', '.json', '.jsonc', '.md', '.mjs',
  '.ps1', '.py', '.sh', '.toml', '.ts', '.tsx', '.txt', '.yml', '.yaml',
]);
const SECRET_PATTERNS = [
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9_]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/g],
  ['aws-access-key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['private-key-block', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g],
  ['authorization-bearer-literal', /authorization\s*[:=]\s*["']Bearer\s+[A-Za-z0-9._~+/=-]{24,}["']/gi],
  ['secret-assignment-literal', /\b(?:CLOUDFLARE_API_TOKEN|SESSION_ENCRYPTION_KEY|GITHUB_APP_CLIENT_SECRET|GITHUB_TOKEN|GITHUB_PAT)\b\s*[:=]\s*["']([^"']{12,})["']/gi],
];

function normalizePath(value) {
  return value.replaceAll('\\', '/').replace(/^\.\/+/, '');
}

function isExampleFile(path) {
  return /(?:^|\.)(?:example|sample|template)$/i.test(path);
}

export function inspectPath(path) {
  const normalized = normalizePath(path);
  const findings = [];
  const segments = normalized.toLowerCase().split('/');
  const basename = segments.at(-1) ?? '';

  if (segments.some((segment) => ['private-data', 'private-inventory', 'vault-backups', '.private'].includes(segment))) {
    findings.push('private-artifact-path');
  }
  if (/^(?:\.env(?:\..*)?|\.dev\.vars(?:\..*)?)$/i.test(basename) && !isExampleFile(basename)) {
    findings.push('local-environment-file');
  }
  if (/\.(?:pem|p12|pfx|key|keystore)$/i.test(basename)) findings.push('credential-file');
  if (/(?:vault-backup|inventory-backup|vault|private-snapshot|candidate|inventory-export)\.json$/i.test(basename)
    || /^collect-everything\.v\d+\.json$/i.test(basename)) findings.push('private-snapshot-filename');
  if (/^(?:public|dist)\//i.test(normalized) && /\.map$/i.test(basename)) findings.push('public-source-map');
  if (/^(?:public|dist)\//i.test(normalized) && /\.(?:zip|tar|gz|db|sqlite)$/i.test(basename)) findings.push('public-archive-or-database');
  return findings;
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isPrivateVaultSnapshot(value) {
  if (!isRecord(value)) return false;
  const catalog = isRecord(value.catalog) ? value.catalog : isRecord(value.data) && isRecord(value.data.catalog) ? value.data.catalog : null;
  return Boolean(catalog && Array.isArray(catalog.cards) && Array.isArray(catalog.sets) && Array.isArray(catalog.ownership));
}

export function inspectText(text) {
  const findings = [];
  for (const [name, pattern] of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (name === 'secret-assignment-literal') {
        const value = (match[1] ?? '').trim();
        if (!value || /^(?:test|synthetic|example|placeholder|your[-_]|change[-_]?me)/i.test(value)) continue;
      }
      findings.push(name);
      break;
    }
  }
  return findings;
}

export function inspectWorkerConfig(path, text) {
  if (normalizePath(path).toLowerCase() !== 'worker/wrangler.jsonc') return [];
  return /"(?:GITHUB_ALLOWED_LOGIN|GITHUB_REPO_OWNER|GITHUB_REPO_NAME|GITHUB_REPO_BRANCH|GITHUB_APP_CLIENT_ID)"\s*:/i.test(text)
    ? ['account-specific-worker-config']
    : [];
}

export function inspectJsonArtifact(path, text) {
  if (!/^(?:public|dist)\//i.test(normalizePath(path)) || !path.toLowerCase().endsWith('.json')) return [];
  try {
    return isPrivateVaultSnapshot(JSON.parse(text)) ? ['private-vault-snapshot'] : [];
  } catch {
    return ['invalid-public-json'];
  }
}

export function inspectStaticArtifact(path, text) {
  if (!/^(?:public|dist)\//i.test(normalizePath(path))) return [];
  const serializedVault = /"schemaVersion"\s*:\s*\d+\s*,\s*"updatedAt"\s*:\s*"[^"]+"\s*,\s*"catalog"\s*:\s*\{\s*"publishers"\s*:/s;
  return serializedVault.test(text) ? ['serialized-vault-signature'] : [];
}

function listWorktreeFiles(includeBuild) {
  const names = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'buffer' })
    .toString('utf8').split('\0').filter(Boolean);
  const paths = new Set(names.map(normalizePath));
  if (includeBuild) {
    const buildRoot = resolve(ROOT, 'dist');
    if (existsSync(buildRoot)) {
      const walk = (directory) => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          if (entry.isSymbolicLink()) continue;
          const full = resolve(directory, entry.name);
          if (entry.isDirectory()) walk(full);
          else paths.add(normalizePath(relative(ROOT, full)));
        }
      };
      walk(buildRoot);
    }
  }
  return [...paths].sort();
}

function listStagedFiles() {
  return execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], { cwd: ROOT, encoding: 'buffer' })
    .toString('utf8').split('\0').filter(Boolean).map(normalizePath);
}

function readStagedFile(path) {
  return execFileSync('git', ['show', ':' + path], { cwd: ROOT, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
}

export function collectFindings({ staged = false, includeBuild = false } = {}) {
  const files = staged ? listStagedFiles() : listWorktreeFiles(includeBuild);
  const findings = [];
  for (const path of files) {
    if (path.startsWith('node_modules/') || path.startsWith('.git/')) continue;
    for (const rule of inspectPath(path)) findings.push({ path, rule });

    const ext = path.slice(path.lastIndexOf('.')).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext)) continue;
    let bytes;
    try {
      bytes = staged ? readStagedFile(path) : readFileSync(resolve(ROOT, path));
    } catch {
      continue;
    }
    const text = bytes.toString('utf8');
    if (text.includes('\0')) continue;
    for (const rule of inspectText(text)) findings.push({ path, rule });
    for (const rule of inspectWorkerConfig(path, text)) findings.push({ path, rule });
    for (const rule of inspectJsonArtifact(path, text)) findings.push({ path, rule });
    for (const rule of inspectStaticArtifact(path, text)) findings.push({ path, rule });
  }
  return findings;
}

function main() {
  const args = new Set(process.argv.slice(2));
  const findings = collectFindings({ staged: args.has('--staged'), includeBuild: args.has('--include-build') });
  if (findings.length) {
    for (const finding of findings) console.error('Privacy check failed: ' + finding.path + ' [' + finding.rule + ']');
    process.exitCode = 1;
    return;
  }
  const scope = args.has('--staged') ? 'staged changes' : args.has('--include-build') ? 'source and public build' : 'repository source';
  console.log('Privacy check passed (' + scope + ').');
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) main();
