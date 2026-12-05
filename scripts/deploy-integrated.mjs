import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cloudflareApi, readCloudState, writeCloudState } from './cloudflare-client.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const website = path.resolve(root, '../Website');
const cli = path.join(website, 'node_modules/wrangler/bin/wrangler.js');
const target = process.argv.find(value => value.startsWith('--target='))?.split('=')[1];
if (!['preview', 'production'].includes(target)) throw new Error('Select --target=preview or --target=production.');
const state = readCloudState();
const config = JSON.parse(fs.readFileSync(path.join(website, 'cloudflare/wrangler.jsonc'), 'utf8'));
if (config.workers_dev !== false || config.preview_urls !== false) throw new Error('Website Worker must remain private.');
if (target === 'production') {
  if (!config.vars.TURNSTILE_SITE_KEY || /^[123]x000/.test(config.vars.TURNSTILE_SITE_KEY)) throw new Error('A real production Turnstile widget is required.');
  const report = JSON.parse(fs.readFileSync(path.join(root, '.tmp/preview-verification.json'), 'utf8'));
  if (report.checks.length !== 7 || !report.temporaryRecordsCleaned) throw new Error('Complete preview verification before production deployment.');
}
function run(cwd, arguments_) {
  const result = spawnSync(process.execPath, arguments_, { cwd, stdio: 'inherit', windowsHide: true });
  if (result.error || result.status !== 0) throw new Error('Deployment step failed. Production Pages has not been changed by subsequent steps.');
}
run(root, ['scripts/verify-build-safety.mjs']);
run(website, [cli, 'deploy', '--config', 'cloudflare/wrangler.jsonc', ...(target === 'preview' ? ['--env', 'preview'] : [])]);
run(root, ['scripts/configure-turnstile.mjs', '--apply', `--target=${target}`]);
const branch = target === 'preview' ? 'website-game-integration' : state.productionBranch;
run(root, [cli, 'pages', 'deploy', 'dist/pages', '--project-name', state.projectName, '--branch', branch, '--commit-message', 'Website integration and secure beta access']);
const deployments = await cloudflareApi(`/accounts/${state.accountId}/pages/projects/${state.projectName}/deployments?env=${target}&per_page=25`);
const latest = deployments.find(item => item.deployment_trigger?.metadata?.branch === branch && item.latest_stage.status === 'success');
if (!latest) throw new Error('Deployment uploaded; verify its final Cloudflare status.');
state[`${target}PagesUrl`] = latest.url;
state[`${target}DeploymentId`] = latest.id;
writeCloudState(state);
console.log(JSON.stringify({ deployed: true, target, url: target === 'production' ? `https://${state.subdomain}` : latest.url }));
