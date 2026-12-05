import { handleRequest, type GatewayContext } from '../cloudflare/gateway/index';

export const onRequest = (context: GatewayContext): Promise<Response> => handleRequest(context);
