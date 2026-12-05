import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { DatabaseSync, backup } from 'node:sqlite';
import { startLocalGateway } from './local-gateway.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const website = path.resolve(root, '../Website');
const localDirectory = path.join(root, '.data/integration');
const gameDirectory = path.join(root, 'dist/local/game');
const children = [];
let gateway;
let stopping = false;

function options() {
  const parsed = { port: 8788, websitePort: 3000, gamePort: 3001, backend: 'socket', skipBuild: false };
  for (const argument of process.argv.slice(2)) {
    if (argument === '--skip-game-build') { parsed.skipBuild = true; continue; }
    const match = argument.match(/^--(port|website-port|game-port|game-backend)=(.+)$/);
    if (!match) throw new Error('Use --port, --website-port, --game-port, --game-backend, or --skip-game-build.');
    if (match[1] === 'game-backend') {
      if (!['socket', 'supabase'].includes(match[2])) throw new Error('Choose socket or supabase for the game backend.');
      parsed.backend = match[2]; continue;
    }
    const value = Number(match[2]);
    if (!Number.isInteger(value) || value < 1024 || value > 65535) throw new Error('Choose a local port from 1024 to 65535.');
    parsed[{ port: 'port', 'website-port': 'websitePort', 'game-port': 'gamePort' }[match[1]]] = value;
  }
  if (new Set([parsed.port, parsed.websitePort, parsed.gamePort]).size !== 3) throw new Error('Each local service needs a different port.');
  return parsed;
}

function readEnv(file) { return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {}; }
const websiteEnv = readEnv(path.join(website, '.env.local'));
const privateEnv = readEnv(path.join(root, '.dev.vars'));
const oldSecretFile = path.join(root, '.tmp/integration-secrets.json');
const oldSecrets = fs.existsSync(oldSecretFile) ? JSON.parse(fs.readFileSync(oldSecretFile, 'utf8')) : {};
const code = process.env.BETA_ACCESS_CODE || privateEnv.BETA_ACCESS_CODE || oldSecrets.BETA_ACCESS_CODE;
fs.mkdirSync(localDirectory, { recursive: true });
const sessionFile = path.join(localDirectory, 'session-secret');
let sessionSecret = process.env.BETA_SESSION_SECRET || privateEnv.BETA_SESSION_SECRET || oldSecrets.localSessionSecret;
if (!sessionSecret) {
  sessionSecret = fs.existsSync(sessionFile) ? fs.readFileSync(sessionFile, 'utf8').trim() : crypto.randomBytes(48).toString('base64url');
  if (!fs.existsSync(sessionFile)) fs.writeFileSync(sessionFile, sessionSecret, { mode: 0o600 });
}
const sensitiveValues = [...Object.entries({ ...process.env, ...websiteEnv, ...privateEnv }).filter(([key, value]) => /PASSWORD|SECRET|TOKEN|PRIVATE_KEY|SERVICE_ROLE|DATABASE_URL/.test(key) && typeof value === 'string' && value.length >= 8).map(([, value]) => value), code, sessionSecret].filter(Boolean);
function safeLog(label, value) {
  let line = value;
  for (const secret of sensitiveValues) line = line.replaceAll(secret, '[redacted]');
  process.stdout.write(`[${label}] ${line}`);
}
function start(label, arguments_, cwd, env) {
  const child = spawn(process.execPath, arguments_, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  child.stdout.on('data', chunk => safeLog(label, chunk.toString()));
  child.stderr.on('data', chunk => safeLog(label, chunk.toString()));
  return child;
}
async function finishChild(child) {
  return new Promise((resolve, reject) => {
    child.once('error', () => reject(new Error('Unable to start a local service.')));
    child.once('exit', code => code === 0 ? resolve() : reject(new Error('A local build or service stopped unexpectedly.')));
  });
}
async function stop(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  if (gateway) await gateway.close().catch(() => {});
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    if (process.platform === 'win32') {
      await new Promise(resolve => {
        const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.once('exit', resolve); killer.once('error', resolve);
      });
    } else child.kill('SIGTERM');
  }
  process.exit(exitCode);
}
async function freePort(port) {
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', () => reject(new Error(`Local port ${port} is already in use. Stop the prior local run or select different ports.`)));
    probe.listen(port, '127.0.0.1', () => probe.close(resolve));
  });
}
async function ready(url, child) {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('A local service stopped during startup.');
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      await response.arrayBuffer();
      if (response.status >= 200 && response.status < 500) return;
    } catch { /* Startup compilation can take a moment. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error('A local service did not become ready within two minutes.');
}

async function main() {
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error('Use Node.js 24 or newer for the website and local SQLite.');
  if (!code || code.length > 256 || sessionSecret.length < 32) throw new Error('Configure BETA_ACCESS_CODE and BETA_SESSION_SECRET privately in .dev.vars.');
  const configuration = options();
  for (const port of [configuration.port, configuration.websitePort, ...(configuration.backend === 'socket' ? [configuration.gamePort] : [])]) await freePort(port);
  const origin = `http://127.0.0.1:${configuration.port}`;
  const databasePath = path.join(localDirectory, 'website.sqlite');
  if (!fs.existsSync(databasePath)) {
    const sourcePath = path.resolve(website, websiteEnv.DATABASE_PATH || 'data/ruang.sqlite');
    if (fs.existsSync(sourcePath)) {
      const source = new DatabaseSync(sourcePath, { readOnly: true });
      try { await backup(source, databasePath); } finally { source.close(); }
    }
  }
  const buildState = path.join(localDirectory, 'game-build.json');
  if (!configuration.skipBuild) {
    const build = start('game-build', ['node_modules/vite/bin/vite.js', 'build', '--mode', configuration.backend === 'socket' ? 'socket' : 'integrated', '--base', '/game/', '--outDir', gameDirectory], root, { ...process.env, VITE_GAME_BACKEND: configuration.backend });
    await finishChild(build);
    fs.writeFileSync(buildState, JSON.stringify({ backend: configuration.backend, builtAt: new Date().toISOString() }));
  } else if (!fs.existsSync(path.join(gameDirectory, 'index.html')) || !fs.existsSync(buildState) || JSON.parse(fs.readFileSync(buildState, 'utf8')).backend !== configuration.backend) {
    throw new Error('Build the selected local game mode once before using --skip-game-build.');
  }
  let gameServer;
  if (configuration.backend === 'socket') {
    gameServer = start('game-server', ['--import', 'tsx', 'apps/server/src/index.ts'], root, {
      ...process.env, NODE_ENV: 'development', HOST: '127.0.0.1', PORT: String(configuration.gamePort), CLIENT_ORIGIN: origin,
      DATABASE_URL: '', ROOM_STORE_FILE: path.join(localDirectory, 'rooms.json'),
    });
  }
  const next = start('website', ['node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', String(configuration.websitePort)], website, {
    ...process.env, NODE_ENV: 'development', RUANG_CLOUDFLARE_BUILD: '', SITE_URL: origin, NEXT_PUBLIC_SITE_URL: origin, DATABASE_PATH: databasePath,
    TURNSTILE_REQUIRED: 'false', TURNSTILE_SECRET_KEY: '', TURNSTILE_SITE_KEY: '', NEXT_PUBLIC_TURNSTILE_SITE_KEY: '',
    RESEND_API_KEY: '', NOTIFICATION_FROM: '', NOTIFICATION_TO: '', NEXT_PUBLIC_PLAUSIBLE_DOMAIN: '', NEXT_PUBLIC_PLAUSIBLE_SCRIPT: '',
  });
  for (const child of [next, gameServer].filter(Boolean)) child.once('exit', () => { if (!stopping) void stop(1); });
  await Promise.all([ready(`http://127.0.0.1:${configuration.websitePort}/`, next), ...(gameServer ? [ready(`http://127.0.0.1:${configuration.gamePort}/api/health`, gameServer)] : [])]);
  gateway = await startLocalGateway({ host: '127.0.0.1', port: configuration.port, websiteOrigin: `http://127.0.0.1:${configuration.websitePort}`, gameDirectory, gameServerOrigin: `http://127.0.0.1:${configuration.gamePort}`, databasePath: path.join(localDirectory, 'beta.sqlite'), betaAccessCode: code, betaSessionSecret: sessionSecret });
  console.log(`\nWebsite + game siap: ${gateway.origin}\nBackend game: ${configuration.backend === 'socket' ? 'lokal (tanpa akun cloud)' : 'Supabase yang sudah dikonfigurasi'}\nTekan Ctrl+C untuk menghentikan semua layanan.\n`);
}
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
main().catch(error => { safeLog('local', `${error instanceof Error ? error.message : 'Local startup failed.'}\n`); void stop(1); });
