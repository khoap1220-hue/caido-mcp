export interface CaidoConfig {
  /** Normalized Caido instance base URL without trailing slash (default: `http://127.0.0.1:8080`) */
  baseUrl: string
  /** Caido Personal Access Token (`caido_...`) for automatic device-flow exchange via `@caido/server-auth` */
  pat?: string
  /** Static or session Bearer access token (`Authorization: Bearer <token>`) */
  accessToken?: string
  /** Optional file path to cache PAT-exchanged access/refresh tokens (`0600` permissions) */
  tokenCachePath?: string
  /** Allow connecting without credentials when Caido is started with `--no-auth` */
  allowUnauthenticated: boolean
  /** When true, mutating tools are omitted from `tools/list` and rejected by `tools/call` */
  readOnly: boolean
  /** When true (default), masks Cookie / Authorization / API-key headers in decoded raw HTTP payloads */
  redactAuthHeaders: boolean
  /** Maximum bytes decoded per raw HTTP request/response payload (default: `8192`) */
  maxRawBytes: number
  /** Per-request HTTP timeout in milliseconds (default: `15000`) */
  timeoutMs: number
}

const TRUTHY_FLAGS = new Set(['1', 'true', 'yes', 'on'])
const FALSY_FLAGS = new Set(['0', 'false', 'no', 'off'])
const UNEXPANDED_TEMPLATE_REGEX = /^\$\{.*\}$/

export const DEFAULT_CAIDO_URL = 'http://127.0.0.1:8080'

export interface LoadCaidoConfigOptions {
  allowMissingAuth?: boolean
}

export function isUnexpandedTemplate(rawValue: string): boolean {
  const trimmed = rawValue.trim()
  return UNEXPANDED_TEMPLATE_REGEX.test(trimmed) || trimmed.includes('${user_config.')
}

export function sanitizeEnvValue(rawValue: string | undefined): string | undefined {
  if (rawValue === undefined) return undefined
  const trimmed = rawValue.trim()
  if (!trimmed || isUnexpandedTemplate(trimmed)) return undefined
  return trimmed
}

export function redactSecret(rawSecret: string): string {
  const trimmed = rawSecret.trim()
  if (trimmed.length <= 10) return '[REDACTED]'
  return `${trimmed.slice(0, 7)}...[REDACTED]`
}

export function normalizeBaseUrl(rawUrl: string | undefined): string {
  const candidate = sanitizeEnvValue(rawUrl) ?? DEFAULT_CAIDO_URL

  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    throw new Error(`Invalid CAIDO_URL "${candidate}": must be a valid http:// or https:// URL`)
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid CAIDO_URL protocol "${parsed.protocol}": only http: and https: are supported`)
  }

  if (parsed.username || parsed.password) {
    throw new Error('CAIDO_URL must not embed credentials; pass CAIDO_PAT or CAIDO_ACCESS_TOKEN instead')
  }

  let cleanPath = parsed.pathname.replace(/\/+$/, '')
  if (cleanPath.endsWith('/graphql')) {
    cleanPath = cleanPath.slice(0, -'/graphql'.length)
  }

  return `${parsed.origin}${cleanPath}`
}

export function normalizeSecretToken(rawToken: string | undefined, envName: string): string | undefined {
  if (rawToken === undefined) return undefined
  const stripped = rawToken.trim().replace(/^Bearer\s+/i, '').trim()
  if (!stripped || isUnexpandedTemplate(stripped)) return undefined
  if (/\s/.test(stripped)) {
    throw new Error(`${envName} must not contain whitespace characters`)
  }
  return stripped
}

export function parseBooleanFlag(rawValue: string | undefined, defaultValue: boolean): boolean {
  const cleaned = sanitizeEnvValue(rawValue)
  if (cleaned === undefined) return defaultValue
  const normalized = cleaned.toLowerCase()
  if (TRUTHY_FLAGS.has(normalized)) return true
  if (FALSY_FLAGS.has(normalized)) return false
  throw new Error(`Invalid boolean flag value "${rawValue}": expected 1/0 or true/false`)
}

export function loadConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  options: LoadCaidoConfigOptions = {},
): CaidoConfig {
  const baseUrl = normalizeBaseUrl(env.CAIDO_URL)
  const pat = normalizeSecretToken(env.CAIDO_PAT, 'CAIDO_PAT')
  const accessToken =
    normalizeSecretToken(env.CAIDO_ACCESS_TOKEN, 'CAIDO_ACCESS_TOKEN') ??
    normalizeSecretToken(env.CAIDO_API_TOKEN, 'CAIDO_API_TOKEN')
  const allowUnauthenticated = parseBooleanFlag(env.CAIDO_ALLOW_NO_AUTH, false)

  if (!pat && !accessToken && !allowUnauthenticated && !options.allowMissingAuth) {
    throw new Error(
      'Authentication required: set CAIDO_PAT (Personal Access Token, caido_...) or CAIDO_ACCESS_TOKEN (Bearer token), or set CAIDO_ALLOW_NO_AUTH=1 for local --no-auth instances.',
    )
  }

  const readOnly = parseBooleanFlag(env.CAIDO_READ_ONLY, false)
  const redactAuthHeaders = parseBooleanFlag(env.CAIDO_REDACT_AUTH_HEADERS, true)

  let maxRawBytes = 8_192
  const cleanedMaxBytes = sanitizeEnvValue(env.CAIDO_MAX_RAW_BYTES)
  if (cleanedMaxBytes !== undefined) {
    const parsedMax = Number(cleanedMaxBytes)
    if (!Number.isInteger(parsedMax) || parsedMax < 256 || parsedMax > 262_144) {
      throw new Error('CAIDO_MAX_RAW_BYTES must be an integer between 256 and 262144')
    }
    maxRawBytes = parsedMax
  }

  let timeoutMs = 15_000
  const cleanedTimeout = sanitizeEnvValue(env.CAIDO_TIMEOUT_MS)
  if (cleanedTimeout !== undefined) {
    const parsedTimeout = Number(cleanedTimeout)
    if (!Number.isInteger(parsedTimeout) || parsedTimeout < 1_000 || parsedTimeout > 120_000) {
      throw new Error('CAIDO_TIMEOUT_MS must be an integer between 1000 and 120000')
    }
    timeoutMs = parsedTimeout
  }

  const tokenCachePath = sanitizeEnvValue(env.CAIDO_TOKEN_CACHE_PATH)

  return {
    baseUrl,
    pat,
    accessToken,
    tokenCachePath,
    allowUnauthenticated,
    readOnly,
    redactAuthHeaders,
    maxRawBytes,
    timeoutMs,
  }
}
