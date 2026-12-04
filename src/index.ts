import type { Server } from '@modelcontextprotocol/sdk/server/index.js'
import {
  ErrorCode,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  McpError,
} from '@modelcontextprotocol/sdk/types.js'
import {
  CAIDO_PROMPT_DEFINITIONS,
  CaidoPromptError,
  getCaidoPromptResult,
} from './tool-schemas.js'

export const PACKAGE_VERSION = '0.1.2'
export const SERVER_CAPABILITIES = { capabilities: { tools: {}, prompts: {} } } as const

export function registerPromptHandlers(server: Server): void {
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: [...CAIDO_PROMPT_DEFINITIONS],
  }))
  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    try {
      return getCaidoPromptResult(request.params.name, request.params.arguments)
    } catch (error) {
      if (error instanceof CaidoPromptError) {
        throw new McpError(ErrorCode.InvalidParams, error.message)
      }
      throw error
    }
  })
}

export { CaidoApiError, CaidoClient } from './client.js'
export type { CaidoClientOptions, TokenProvider } from './client.js'
export {
  DEFAULT_CAIDO_URL,
  isUnexpandedTemplate,
  loadConfigFromEnv,
  normalizeBaseUrl,
  normalizeSecretToken,
  parseBooleanFlag,
  redactSecret,
  sanitizeEnvValue,
} from './config.js'
export type { CaidoConfig, LoadCaidoConfigOptions } from './config.js'
export {
  createCaidoServer,
  SERVER_NAME,
  SERVER_VERSION,
  wireCaidoPromptHandlers,
} from './server.js'
export type { CreateServerOptions } from './server.js'
export {
  CAIDO_PROMPT_DEFINITIONS,
  CaidoPromptError,
  getCaidoPromptResult,
} from './tool-schemas.js'
export { ALL_TOOL_DEFINITIONS, dispatchToolCall, getEnabledToolDefinitions } from './tools.js'
export type { RegisteredToolDefinition } from './tools.js'
export { decodeAndSanitizeHttpRaw, redactRawHttpHeaders } from './types.js'
export type {
  CaidoConnection,
  CaidoFilterPreset,
  CaidoFinding,
  CaidoHealth,
  CaidoPageInfo,
  CaidoProject,
  CaidoRequestRecord,
  CaidoResponseRecord,
  CaidoScope,
  CaidoViewer,
  DecodedHttpPayload,
  FindingOrderBy,
  RequestOrderBy,
  SortOrdering,
} from './types.js'
