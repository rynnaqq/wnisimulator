import fs from 'node:fs';
import crypto from 'node:crypto';
import { cloudflareApi, readCloudState } from './cloudflare-client.mjs';

const state = readCloudState();
const file = new URL('../.tmp/integration-secrets.json', import.meta.url);
const existing = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const code = process.env.BETA_ACCESS_CODE || existing.BETA_ACCESS_CODE;
if (!code || typeof code !== 'string' || code.length > 256) throw new Error('Provide the beta code through the private environment or existing private secrets file.');
const secrets = {
  BETA_ACCESS_CODE: code,
  productionSessionSecret: existing.productionSessionSecret || crypto.randomBytes(48).toString('base64url'),
  previewSessionSecret: existing.previewSessionSecret || crypto.randomBytes(48).toString('base64url'),
  localSessionSecret: existing.localSessionSecret || crypto.randomBytes(48).toString('base64url'),
};
fs.writeFileSync(file, `${JSON.stringify(secrets)}\n`, { mode: 0o600 });
fs.writeFileSync(new URL('../.dev.vars', import.meta.url), [
  `BETA_ACCESS_CODE=${JSON.stringify(code)}`,
  `BETA_SESSION_SECRET=${JSON.stringify(secrets.localSessionSecret)}`,
].join('\n') + '\n', { mode: 0o600 });
const deployment_configs = {};
for (const [environment, sessionSecret] of [['production', secrets.productionSessionSecret], ['preview', secrets.previewSessionSecret]]) {
  deployment_configs[environment] = {
    env_vars: {
      BETA_ACCESS_CODE: { type: 'secret_text', value: code },
      BETA_SESSION_SECRET: { type: 'secret_text', value: sessionSecret },
    },
    d1_databases: { DB: { id: state[environment].databaseId } },
    services: { WEBSITE: { service: state[environment].workerName, environment: 'production' } },
    compatibility_date: '2026-10-19', compatibility_flags: ['nodejs_compat'],
  };
}
await cloudflareApi(`/accounts/${state.accountId}/pages/projects/${state.projectName}`, { method: 'PATCH', body: { deployment_configs } });
console.log(JSON.stringify({ configured: true, environments: ['production', 'preview'], secretNames: ['BETA_ACCESS_CODE', 'BETA_SESSION_SECRET'] }));
