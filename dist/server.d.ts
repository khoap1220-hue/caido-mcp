import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CaidoClient } from './client.js';
import type { CaidoConfig } from './config.js';
import { SERVER_NAME, SERVER_VERSION } from './tool-schemas.js';
export { SERVER_NAME, SERVER_VERSION };
export interface CreateServerOptions {
    config: CaidoConfig;
    client?: CaidoClient;
}
export declare function wireCaidoPromptHandlers(server: Server): void;
export declare function createCaidoServer(options: CreateServerOptions): Server;
