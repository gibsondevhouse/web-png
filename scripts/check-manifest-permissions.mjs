import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const EXPECTED_PERMISSIONS = ['activeTab', 'scripting'];
const FORBIDDEN_ARRAY_FIELDS = [
  'optional_permissions',
  'host_permissions',
  'optional_host_permissions',
];

const manifestPath = resolve(process.argv[2] ?? '.output/chrome-mv3/manifest.json');

let raw;
try {
  raw = readFileSync(manifestPath, 'utf8');
} catch (error) {
  console.error(`Failed to read manifest at ${manifestPath}:`, error);
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(raw);
} catch (error) {
  console.error(`Failed to parse manifest JSON at ${manifestPath}:`, error);
  process.exit(1);
}

const violations = [];

if (manifest.manifest_version !== 3) {
  violations.push(`Expected manifest_version 3, got ${String(manifest.manifest_version)}`);
}

if (!Array.isArray(manifest.permissions)) {
  violations.push('Expected manifest.permissions to be an array.');
} else {
  const actual = [...manifest.permissions].sort();
  const expected = [...EXPECTED_PERMISSIONS].sort();
  if (
    actual.length !== expected.length ||
    actual.some((permission, index) => permission !== expected[index])
  ) {
    violations.push(
      `Expected exact permissions [${expected.join(', ')}], got [${actual.join(', ')}]`,
    );
  }
}

for (const field of FORBIDDEN_ARRAY_FIELDS) {
  const value = manifest[field];
  if (value !== undefined && (!Array.isArray(value) || value.length > 0)) {
    violations.push(`Expected ${field} to be absent or empty, got ${JSON.stringify(value)}`);
  }
}

if (!manifest.action || typeof manifest.action !== 'object') {
  violations.push('Expected manifest.action object to be defined.');
} else if (manifest.action.default_popup !== undefined) {
  violations.push(
    `Expected manifest.action.default_popup to be undefined, got ${JSON.stringify(manifest.action.default_popup)}`,
  );
}

const captureShortcut = manifest.commands?.['capture-page']?.suggested_key?.default;
if (captureShortcut !== 'Alt+Shift+P') {
  violations.push(
    `Expected commands['capture-page'].suggested_key.default to be 'Alt+Shift+P', got ${JSON.stringify(captureShortcut)}`,
  );
}

if (violations.length > 0) {
  console.error(`Manifest permission check failed for ${manifestPath}:`);
  for (const violation of violations) {
    console.error(`- ${violation}`);
  }
  process.exit(1);
}

console.log(
  `OK: ${manifestPath} verified (MV3, permissions=[${EXPECTED_PERMISSIONS.join(', ')}], command=Alt+Shift+P, no default_popup).`,
);
