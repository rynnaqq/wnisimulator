import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const privateValues = new Set();
function collect(value) { if (typeof value === 'string' && value.length >= 8) privateValues.add(value); }
for (const name of ['integration-secrets.json', 'integration-turnstile.json']) {
  const file = path.join(root, '.tmp', name);
  if (!fs.existsSync(file)) continue;
  for (const [key, value] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) if (key !== 'siteKey') collect(value);
}
for (const name of ['../Website/.env.local', '.env', '.env.local', '.env.production', 'apps/web/.env.local']) {
  const file = path.resolve(root, name);
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && /PASSWORD|SECRET|SERVICE_ROLE|PRIVATE_KEY|API_TOKEN|DATABASE_URL/.test(match[1])) collect(match[2].replace(/^(["'])(.*)\1$/, '$2'));
  }
}
for (const file of [process.env.APPDATA && path.join(process.env.APPDATA, 'xdg.config/.wrangler/config/default.toml'), path.join(os.homedir(), '.config/.wrangler/config/default.toml')].filter(Boolean)) {
  if (!fs.existsSync(file)) continue;
  for (const match of fs.readFileSync(file, 'utf8').matchAll(/^(?:oauth_token|refresh_token)\s*=\s*"([^"]+)"/gm)) collect(match[1]);
}
function files(directory) { return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? entry.name === 'node_modules' ? [] : files(path.join(directory, entry.name)) : [path.join(directory, entry.name)]); }
const outputs = [path.join(root, 'dist/pages'), path.resolve(root, '../Website/.open-next')];
let scanned = 0;
let publicFiles = 0;
for (const output of outputs) {
  for (const file of files(output)) {
    const bytes = fs.readFileSync(file);
    const relative = path.relative(output, file).replaceAll('\\', '/');
    const isPublic = output.endsWith('pages') || relative.startsWith('assets/');
    if (isPublic) {
      publicFiles++;
      if (/(^|\/)(?:\.env[^/]*|\.tmp|data|tests|scripts)(\/|$)|\.(?:map|sqlite|sql|toml)$/i.test(relative)) throw new Error('Private artifact detected in public build output.');
    }
    for (const value of privateValues) if (bytes.includes(Buffer.from(value))) throw new Error('A private value was found in generated output; deployment stopped.');
    scanned++;
  }
}
console.log(JSON.stringify({ buildSafetyPassed: true, generatedFilesScanned: scanned, publicFilesChecked: publicFiles, privateValueMatches: 0 }));
