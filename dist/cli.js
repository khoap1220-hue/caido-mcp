#!/usr/bin/env node
import { loadConfigFromEnv } from './config.js';
import { CAIDO_PROMPT_DEFINITIONS, CaidoPromptError, getCaidoPromptResult, getEnabledToolDefinitions, LATEST_PROTOCOL_VERSION, SERVER_NAME, SERVER_VERSION, SUPPORTED_PROTOCOL_VERSIONS, } from './tool-schemas.js';
function writeJsonRpc(payload) {
    process.stdout.write(`${JSON.stringify(payload)}\n`);
}
function negotiateProtocolVersion(requested) {
    if (typeof requested === 'string' &&
        SUPPORTED_PROTOCOL_VERSIONS.includes(requested)) {
        return requested;
    }
    return LATEST_PROTOCOL_VERSION;
}
async function main() {
    let config;
    try {
        config = loadConfigFromEnv(process.env, { allowMissingAuth: true });
    }
    catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        process.stderr.write(`[caido-mcp] Configuration error: ${detail}\n`);
        process.exit(1);
    }
    const enabledTools = getEnabledToolDefinitions(config.readOnly).map((entry) => entry.tool);
    let dispatcherPromise = null;
    let inFlight = 0;
    let stdinClosed = false;
    const getDispatcher = () => {
        if (!dispatcherPromise) {
            dispatcherPromise = (async () => {
                const [{ CaidoClient }, { dispatchToolCall }] = await Promise.all([
                    import('./client.js'),
                    import('./tools.js'),
                ]);
                const client = new CaidoClient(config);
                return {
                    call: (toolName, rawArgs) => dispatchToolCall(client, config.readOnly, toolName, rawArgs),
                };
            })();
        }
        return dispatcherPromise;
    };
    const shutdown = () => {
        process.exit(0);
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    const handleMessage = async (msg) => {
        const method = msg.method;
        const hasId = msg.id !== undefined;
        if (!method || !hasId || method.startsWith('notifications/')) {
            return;
        }
        if (method === 'ping') {
            writeJsonRpc({ jsonrpc: '2.0', id: msg.id, result: {} });
            return;
        }
        if (method === 'initialize') {
            const protocolVersion = negotiateProtocolVersion(msg.params?.protocolVersion);
            writeJsonRpc({
                jsonrpc: '2.0',
                id: msg.id,
                result: {
                    protocolVersion,
                    capabilities: { tools: {}, prompts: {} },
                    serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
                },
            });
            return;
        }
        if (method === 'tools/list') {
            writeJsonRpc({
                jsonrpc: '2.0',
                id: msg.id,
                result: { tools: enabledTools },
            });
            return;
        }
        if (method === 'prompts/list') {
            writeJsonRpc({
                jsonrpc: '2.0',
                id: msg.id,
                result: { prompts: CAIDO_PROMPT_DEFINITIONS },
            });
            return;
        }
        if (method === 'prompts/get') {
            const promptName = typeof msg.params?.name === 'string' ? msg.params.name : '';
            const rawArgs = typeof msg.params?.arguments === 'object' && msg.params.arguments !== null
                ? msg.params.arguments
                : undefined;
            try {
                const result = getCaidoPromptResult(promptName, rawArgs);
                writeJsonRpc({ jsonrpc: '2.0', id: msg.id, result });
            }
            catch (error) {
                const code = error instanceof CaidoPromptError ? -32602 : -32603;
                const detail = error instanceof Error ? error.message : String(error);
                writeJsonRpc({
                    jsonrpc: '2.0',
                    id: msg.id,
                    error: { code, message: detail },
                });
            }
            return;
        }
        if (method === 'tools/call') {
            const toolName = typeof msg.params?.name === 'string' ? msg.params.name : '';
            const rawArgs = typeof msg.params?.arguments === 'object' && msg.params.arguments !== null
                ? msg.params.arguments
                : undefined;
            try {
                const dispatcher = await getDispatcher();
                const result = await dispatcher.call(toolName, rawArgs);
                writeJsonRpc({ jsonrpc: '2.0', id: msg.id, result });
            }
            catch (error) {
                const detail = error instanceof Error ? error.message : String(error);
                writeJsonRpc({
                    jsonrpc: '2.0',
                    id: msg.id,
                    error: { code: -32603, message: detail },
                });
            }
            return;
        }
        writeJsonRpc({
            jsonrpc: '2.0',
            id: msg.id,
            error: { code: -32601, message: `Method not found: ${method}` },
        });
    };
    let buffer = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed)
                continue;
            let parsed;
            try {
                parsed = JSON.parse(trimmed);
            }
            catch {
                writeJsonRpc({
                    jsonrpc: '2.0',
                    id: null,
                    error: { code: -32700, message: 'Parse error' },
                });
                continue;
            }
            inFlight += 1;
            void handleMessage(parsed).finally(() => {
                inFlight -= 1;
                if (stdinClosed && inFlight === 0) {
                    shutdown();
                }
            });
        }
    });
    process.stdin.on('end', () => {
        stdinClosed = true;
        if (inFlight === 0) {
            shutdown();
        }
    });
}
main().catch((error) => {
    const detail = error instanceof Error ? error.message : String(error);
    process.stderr.write(`[caido-mcp] Fatal startup error: ${detail}\n`);
    process.exit(1);
});
//# sourceMappingURL=cli.js.map