import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ErrorCode, GetPromptRequestSchema, ListPromptsRequestSchema, ListToolsRequestSchema, McpError, } from '@modelcontextprotocol/sdk/types.js';
import { CaidoClient } from './client.js';
import { CAIDO_PROMPT_DEFINITIONS, CaidoPromptError, getCaidoPromptResult, SERVER_NAME, SERVER_VERSION, } from './tool-schemas.js';
import { dispatchToolCall, getEnabledToolDefinitions } from './tools.js';
export { SERVER_NAME, SERVER_VERSION };
export function wireCaidoPromptHandlers(server) {
    server.setRequestHandler(ListPromptsRequestSchema, async () => ({
        prompts: [...CAIDO_PROMPT_DEFINITIONS],
    }));
    server.setRequestHandler(GetPromptRequestSchema, async (request) => {
        const rawArgs = typeof request.params.arguments === 'object' && request.params.arguments !== null
            ? request.params.arguments
            : undefined;
        try {
            return getCaidoPromptResult(request.params.name, rawArgs);
        }
        catch (error) {
            if (error instanceof CaidoPromptError) {
                throw new McpError(ErrorCode.InvalidParams, error.message);
            }
            throw error;
        }
    });
}
export function createCaidoServer(options) {
    const client = options.client ?? new CaidoClient(options.config);
    const enabledTools = getEnabledToolDefinitions(options.config.readOnly);
    const server = new Server({
        name: SERVER_NAME,
        version: SERVER_VERSION,
    }, {
        capabilities: {
            tools: {},
            prompts: {},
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
    wireCaidoPromptHandlers(server);
    return server;
}
//# sourceMappingURL=server.js.map