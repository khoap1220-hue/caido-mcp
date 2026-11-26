import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { CaidoClient } from './client.js';
import { dispatchToolCall, getEnabledToolDefinitions } from './tools.js';
export const SERVER_NAME = 'caido-mcp';
export const SERVER_VERSION = '0.1.0';
export function createCaidoServer(options) {
    const client = options.client ?? new CaidoClient(options.config);
    const enabledTools = getEnabledToolDefinitions(options.config.readOnly);
    const server = new Server({
        name: SERVER_NAME,
        version: SERVER_VERSION,
    }, {
        capabilities: {
            tools: {},
        },
    });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
        tools: enabledTools.map((entry) => entry.tool),
    }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
        const args = typeof request.params.arguments === 'object' && request.params.arguments !== null
            ? request.params.arguments
            : undefined;
        return dispatchToolCall(client, options.config.readOnly, request.params.name, args);
    });
    return server;
}
//# sourceMappingURL=server.js.map