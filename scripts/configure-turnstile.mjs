import fs from 'node:fs';
import { cloudflareApi, readCloudState, writeCloudState } from './cloudflare-client.mjs';

const state = readCloudState();
const base = `/accounts/${state.accountId}`;
const secretFile = new URL('../.tmp/integration-turnstile.json', import.meta.url);
const apply = process.argv.includes('--apply');
let credentials = fs.existsSync(secretFile) ? JSON.parse(fs.readFileSync(secretFile, 'utf8')) : null;
const name = 'Ruang website brief';
if (!credentials) {
  const widgets = await cloudflareApi(`${base}/challenges/widgets`);
  const existing = widgets.find(widget => widget.name === name);
  let widget = existing && await cloudflareApi(`${base}/challenges/widgets/${existing.sitekey}`);
  if (!widget && apply) {
    widget = await cloudflareApi(`${base}/challenges/widgets`, {
      method: 'POST', body: { name, mode: 'managed', domains: [state.subdomain] },
    });
  }
  if (widget) {
    if (!widget.sitekey || !widget.secret || widget.sitekey.startsWith('1x000')) throw new Error('A production Turnstile widget is required.');
    credentials = { siteKey: widget.sitekey, secret: widget.secret };
    fs.writeFileSync(secretFile, `${JSON.stringify(credentials)}\n`, { mode: 0o600 });
  }
}
if (!credentials) throw new Error('Run with --apply to configure the production Turnstile widget.');
if (!credentials.secret || !credentials.siteKey || /^[123]x000/.test(credentials.secret)) throw new Error('Test keys are forbidden in production.');
state.turnstile = { siteKey: credentials.siteKey, hostname: state.subdomain };
writeCloudState(state);
const target = process.argv.find(argument => argument.startsWith('--target='))?.split('=')[1];
if (target) {
  if (!['preview', 'production'].includes(target)) throw new Error('Select preview or production.');
  if (!apply) throw new Error('Secret binding requires --apply.');
  const secret = target === 'preview' ? '1x0000000000000000000000000000000AA' : credentials.secret;
  await cloudflareApi(`${base}/workers/scripts/${state[target].workerName}/secrets`, {
    method: 'PUT', body: { name: 'TURNSTILE_SECRET_KEY', text: secret, type: 'secret_text' },
  });
}
console.log(JSON.stringify({ turnstileReady: true, productionHostnameConfigured: true, secretBoundTo: target || null }));
