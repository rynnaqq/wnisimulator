import fs from 'node:fs';
import { cloudflareApi, readCloudState, writeCloudState } from './cloudflare-client.mjs';

const state = readCloudState();
const base = `/accounts/${state.accountId}`;
const databases = await cloudflareApi(`${base}/d1/database`);
let buckets = [];
let r2Enabled = true;
try {
  const bucketsResult = await cloudflareApi(`${base}/r2/buckets`);
  buckets = bucketsResult.buckets || bucketsResult;
} catch (error) {
  if (error.status !== 403 || !error.codes?.includes(10042)) throw error;
  r2Enabled = false;
}
const apply = process.argv.includes('--apply');
const environments = [
  { name: 'production', databaseName: 'ruang-website', bucketName: 'ruang-website-uploads', workerName: 'ruang-website' },
  { name: 'preview', databaseName: 'ruang-website-preview', bucketName: 'ruang-website-uploads-preview', workerName: 'ruang-website-preview' },
];
for (const environment of environments) {
  let database = databases.find(entry => entry.name === environment.databaseName);
  let bucket = buckets.find(entry => entry.name === environment.bucketName);
  if (!database && apply) database = await cloudflareApi(`${base}/d1/database`, { method: 'POST', body: { name: environment.databaseName } });
  if (r2Enabled && !bucket && apply) bucket = await cloudflareApi(`${base}/r2/buckets`, { method: 'POST', body: { name: environment.bucketName } });
  state[environment.name] = { ...environment, databaseId: database?.uuid ?? null, bucketExists: Boolean(bucket), uploadStorage: r2Enabled ? 'r2' : 'd1' };
}
writeCloudState(state);
if (environments.some(env => !state[env.name].databaseId || (r2Enabled && !state[env.name].bucketExists))) {
  console.log(JSON.stringify({ ready: false, action: 'Run with --apply to create the named integration resources.' }));
  process.exitCode = 1;
} else {
  const origin = `https://${state.subdomain}`;
  const workerConfig = {
    $schema: '../node_modules/wrangler/config-schema.json', name: state.production.workerName,
    main: 'worker.ts', compatibility_date: '2026-10-19', compatibility_flags: ['nodejs_compat', 'global_fetch_strictly_public'],
    workers_dev: false, preview_urls: false, upload_source_maps: false, minify: true,
    assets: { directory: '../.open-next/assets', binding: 'ASSETS' },
    vars: { SITE_URL: origin, NEXT_PUBLIC_SITE_URL: origin, TURNSTILE_REQUIRED: 'true', TURNSTILE_SITE_KEY: state.turnstile?.siteKey || '' },
    d1_databases: [{ binding: 'DB', database_name: state.production.databaseName, database_id: state.production.databaseId, migrations_dir: 'migrations' }],
    ...(r2Enabled ? { r2_buckets: [{ binding: 'UPLOADS', bucket_name: state.production.bucketName }] } : {}),
    env: { preview: {
      name: state.preview.workerName, workers_dev: false, preview_urls: false,
      vars: { SITE_URL: '', NEXT_PUBLIC_SITE_URL: origin, TURNSTILE_REQUIRED: 'true', TURNSTILE_SITE_KEY: '1x00000000000000000000AA', RUANG_PREVIEW: '1' },
      d1_databases: [{ binding: 'DB', database_name: state.preview.databaseName, database_id: state.preview.databaseId, migrations_dir: 'migrations' }],
      ...(r2Enabled ? { r2_buckets: [{ binding: 'UPLOADS', bucket_name: state.preview.bucketName }] } : {}),
    } },
  };
  fs.writeFileSync(new URL('../../Website/cloudflare/wrangler.jsonc', import.meta.url), `${JSON.stringify(workerConfig, null, 2)}\n`);
  const pages = `name = "${state.projectName}"\ncompatibility_date = "2026-10-19"\ncompatibility_flags = ["nodejs_compat"]\npages_build_output_dir = "./dist/pages"\n\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "${state.production.databaseName}"\ndatabase_id = "${state.production.databaseId}"\n\n[[services]]\nbinding = "WEBSITE"\nservice = "${state.production.workerName}"\n\n[env.preview]\n\n[[env.preview.d1_databases]]\nbinding = "DB"\ndatabase_name = "${state.preview.databaseName}"\ndatabase_id = "${state.preview.databaseId}"\n\n[[env.preview.services]]\nbinding = "WEBSITE"\nservice = "${state.preview.workerName}"\n`;
  fs.writeFileSync(new URL('../wrangler.toml', import.meta.url), pages);
  console.log(JSON.stringify({ ready: true, project: state.projectName, uploadStorage: r2Enabled ? 'r2' : 'd1', environments: environments.map(env => env.name) }));
}
