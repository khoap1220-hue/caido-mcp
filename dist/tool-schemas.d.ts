import type { GetPromptResult, Prompt, Tool } from '@modelcontextprotocol/sdk/types.js';
export declare const SERVER_NAME = "caido-mcp";
export declare const SERVER_VERSION = "0.1.2";
export declare const SUPPORTED_PROTOCOL_VERSIONS: readonly ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"];
export declare const LATEST_PROTOCOL_VERSION = "2025-11-25";
export interface RegisteredToolDefinition {
    tool: Tool;
    writeOperation: boolean;
}
export declare const REQUEST_ORDER_ENUM: readonly ["CREATED_AT", "FILE_EXTENSION", "HOST", "ID", "METHOD", "PATH", "QUERY", "RESP_LENGTH", "RESP_ROUNDTRIP_TIME", "RESP_STATUS_CODE", "SOURCE"];
export declare const FINDING_ORDER_ENUM: readonly ["CREATED_AT", "HOST", "ID", "PATH", "REPORTER", "TITLE"];
export declare const ORDERING_ENUM: readonly ["ASC", "DESC"];
export declare const ALL_TOOL_DEFINITIONS: readonly RegisteredToolDefinition[];
export declare function getEnabledToolDefinitions(readOnly: boolean): RegisteredToolDefinition[];
export declare class CaidoPromptError extends Error {
    constructor(message: string);
}
export declare const CAIDO_PROMPT_DEFINITIONS: readonly Prompt[];
export declare function getCaidoPromptResult(name: string, rawArgs?: Record<string, unknown>): GetPromptResult;
