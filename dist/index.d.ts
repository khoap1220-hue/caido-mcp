import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
export declare const PACKAGE_VERSION = "0.1.2";
export declare const SERVER_CAPABILITIES: {
    readonly capabilities: {
        readonly tools: {};
        readonly prompts: {};
    };
};
export declare function registerPromptHandlers(server: Server): void;
export { CaidoApiError, CaidoClient } from './client.js';
export type { CaidoClientOptions, TokenProvider } from './client.js';
export { DEFAULT_CAIDO_URL, isUnexpandedTemplate, loadConfigFromEnv, normalizeBaseUrl, normalizeSecretToken, parseBooleanFlag, redactSecret, sanitizeEnvValue, } from './config.js';
export type { CaidoConfig, LoadCaidoConfigOptions } from './config.js';
export { createCaidoServer, SERVER_NAME, SERVER_VERSION, wireCaidoPromptHandlers, } from './server.js';
export type { CreateServerOptions } from './server.js';
export { CAIDO_PROMPT_DEFINITIONS, CaidoPromptError, getCaidoPromptResult, } from './tool-schemas.js';
export { ALL_TOOL_DEFINITIONS, dispatchToolCall, getEnabledToolDefinitions } from './tools.js';
export type { RegisteredToolDefinition } from './tools.js';
export { decodeAndSanitizeHttpRaw, redactRawHttpHeaders } from './types.js';
export type { CaidoConnection, CaidoFilterPreset, CaidoFinding, CaidoHealth, CaidoPageInfo, CaidoProject, CaidoRequestRecord, CaidoResponseRecord, CaidoScope, CaidoViewer, DecodedHttpPayload, FindingOrderBy, RequestOrderBy, SortOrdering, } from './types.js';
