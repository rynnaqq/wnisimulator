import type { Server } from 'node:http';

export interface LocalGatewayOptions {
  host?: '127.0.0.1';
  port?: number;
  websiteOrigin?: string;
  gameDirectory: string;
  gameServerOrigin?: string;
  databasePath: string;
  betaAccessCode: string;
  betaSessionSecret: string;
}

export function startLocalGateway(options: LocalGatewayOptions): Promise<{
  server: Server;
  origin: string;
  close(): Promise<void>;
}>;
