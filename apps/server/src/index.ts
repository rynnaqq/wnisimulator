import { createGameServer } from './server';

try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';
const server = await createGameServer();

await server.listen(port, host);
console.log(`WNI Simulator server listening on http://${host}:${port}`);

const shutdown = async () => {
  await server.close();
  process.exit(0);
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
