import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js';
import type { CaidoClient } from './client.js';
export interface RegisteredToolDefinition {
    tool: Tool;
    writeOperation: boolean;
}
export declare const ALL_TOOL_DEFINITIONS: readonly RegisteredToolDefinition[];
export declare function getEnabledToolDefinitions(readOnly: boolean): RegisteredToolDefinition[];
export declare function dispatchToolCall(client: CaidoClient, readOnly: boolean, toolName: string, rawArgs: Record<string, unknown> | undefined): Promise<CallToolResult>;
