import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const website = path.resolve(root, '../Website');
for (const [cwd, script] of [[website, 'scripts/build-cloudflare.mjs'], [root, 'scripts/build-pages.mjs'], [root, 'scripts/verify-build-safety.mjs']]) {
  const result = spawnSync(process.execPath, [path.join(cwd, script)], { cwd, stdio: 'inherit', env: process.env });
  if (result.error || result.status !== 0) process.exit(result.status || 1);
}
console.log('Website Worker and combined Pages assets are ready.');
