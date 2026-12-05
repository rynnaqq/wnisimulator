import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export class CloudflareError extends Error {
  constructor(status, codes) {
    super(`Cloudflare request failed (HTTP ${status}; codes ${codes.join(', ') || 'unavailable'}).`);
    this.status = status;
    this.codes = codes;
  }
}

function accessToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  const roots = [
    process.env.APPDATA && path.join(process.env.APPDATA, 'xdg.config/.wrangler/config/default.toml'),
    path.join(os.homedir(), '.config/.wrangler/config/default.toml'),
  ].filter(Boolean);
  for (const file of roots) {
    if (!fs.existsSync(file)) continue;
    let content = fs.readFileSync(file, 'utf8');
    const expires = content.match(/^expiration_time\s*=\s*"([^"]+)"/m)?.[1];
    if (expires && Date.parse(expires) <= Date.now() + 10_000) {
      const cli = fileURLToPath(new URL('../../Website/node_modules/wrangler/bin/wrangler.js', import.meta.url));
      const renewed = spawnSync(process.execPath, [cli, 'whoami'], { encoding: 'utf8', windowsHide: true, timeout: 45_000 });
      if (renewed.error || renewed.status !== 0) throw new Error('Cloudflare OAuth refresh failed. Run Wrangler login again.');
      content = fs.readFileSync(file, 'utf8');
    }
    const value = content.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1];
    if (value) return value;
  }
  throw new Error('Cloudflare authentication is unavailable. Run the installed Wrangler login flow.');
}

export async function cloudflareApi(endpoint, { method = 'GET', body, rawBody, headers = {} } = {}) {
  if (!endpoint.startsWith('/accounts')) throw new Error('Unsupported Cloudflare API path.');
  const requestHeaders = { Authorization: `Bearer ${accessToken()}`, ...headers };
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
  const response = await fetch(`https://api.cloudflare.com/client/v4${endpoint}`, {
    method, headers: requestHeaders, body: body === undefined ? rawBody : JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const data = await response.json();
  if (!response.ok || data.success === false) {
    throw new CloudflareError(response.status, (data.errors || []).map(error => error.code));
  }
  return data.result;
}

export function readCloudState() {
  const file = new URL('../.tmp/integration-cloud-state.json', import.meta.url);
  if (!fs.existsSync(file)) throw new Error('Run cloudflare-prepare.mjs first.');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeCloudState(state) {
  const file = new URL('../.tmp/integration-cloud-state.json', import.meta.url);
  fs.mkdirSync(path.dirname(fileURLToPath(file)), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}
