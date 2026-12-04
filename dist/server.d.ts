import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CaidoClient } from './client.js';
import type { CaidoConfig } from './config.js';
export declare const SERVER_NAME = "caido-mcp";
export declare const SERVER_VERSION = "0.1.1";
export interface CreateServerOptions {
    config: CaidoConfig;
    client?: CaidoClient;
}
export declare function createCaidoServer(options: CreateServerOptions): Server;
