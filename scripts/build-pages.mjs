import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist/pages');
fs.mkdirSync(output, { recursive: true });
const built = spawnSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'integrated'], {
  cwd: root, stdio: 'inherit',
});
if (built.status !== 0 || built.error) process.exit(built.status || 1);
for (const file of ['_headers', '_redirects']) {
  const nested = path.join(output, 'game', file);
  if (fs.existsSync(nested)) fs.unlinkSync(nested);
}
fs.writeFileSync(path.join(output, '_routes.json'), `${JSON.stringify({ version: 1, include: ['/*'], exclude: [] }, null, 2)}\n`);
fs.writeFileSync(path.join(output, '_headers'), '/game/*\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n');
const unexpected = [];
function check(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { check(file); continue; }
    if (!entry.isFile() || /(?:^\.|\.(?:map|sqlite|sql|toml|env|md)$)/i.test(entry.name)) unexpected.push(path.relative(output, file));
  }
}
check(output);
if (unexpected.length) throw new Error(`Unexpected private or source files in Pages output: ${unexpected.join(', ')}`);
console.log('Combined Pages game assets built with the /game/ base path and middleware routing.');
