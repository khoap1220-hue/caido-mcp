export interface CaidoHealth {
  name: string
  version: string
  ready: boolean
}

export interface CaidoViewer {
  typename: 'CloudUser' | 'GuestUser' | 'ScriptUser' | string
  id: string
  email?: string
  name?: string
  plan?: string
  entitlements?: string[]
}

export interface CaidoProject {
  id: string
  name: string
  path: string
  status: string
  temporary: boolean
  readOnly: boolean
  size: number
  version: string
  createdAt: string
  updatedAt: string
}

export interface CaidoScope {
  id: string
  name: string
  allowlist: string[]
  denylist: string[]
  indexed: boolean
}

export interface CaidoFilterPreset {
  id: string
  name: string
  alias: string
  kind: 'HTTPQL' | 'StreamQL'
  clause: string
}

export interface DecodedHttpPayload {
  text: string
  byteLength: number
  truncated: boolean
  redactedHeaders: string[]
}

export interface CaidoResponseRecord {
  id: string
  statusCode: number
  roundtripTimeMs: number
  length: number
  createdAt: string
  raw?: DecodedHttpPayload
}

export interface CaidoRequestRecord {
  id: string
  host: string
  port: number
  method: string
  path: string
  query: string
  isTls: boolean
  color?: string
  createdAt: string
  raw?: DecodedHttpPayload
  response?: CaidoResponseRecord
}

export interface CaidoFinding {
  id: string
  requestId: string
  title: string
  reporter: string
  description?: string
  dedupeKey?: string
  host: string
  path: string
  hidden: boolean
  createdAt: string
}

export interface CaidoPageInfo {
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: string | null
  endCursor: string | null
}

export interface CaidoConnection<TNode> {
  items: Array<{ cursor: string; node: TNode }>
  pageInfo: CaidoPageInfo
}

export type RequestOrderBy =
  | 'CREATED_AT'
  | 'FILE_EXTENSION'
  | 'HOST'
  | 'ID'
  | 'METHOD'
  | 'PATH'
  | 'QUERY'
  | 'RESP_LENGTH'
  | 'RESP_ROUNDTRIP_TIME'
  | 'RESP_STATUS_CODE'
  | 'SOURCE'

export type FindingOrderBy = 'CREATED_AT' | 'HOST' | 'ID' | 'PATH' | 'REPORTER' | 'TITLE'

export type SortOrdering = 'ASC' | 'DESC'

const SENSITIVE_HTTP_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
])

export function redactRawHttpHeaders(rawText: string): { text: string; redactedHeaders: string[] } {
  const crlfSplit = rawText.indexOf('\r\n\r\n')
  const lfSplit = rawText.indexOf('\n\n')

  let headerEnd = -1
  let delimiter = '\r\n\r\n'
  let lineBreak = '\r\n'

  if (crlfSplit !== -1 && (lfSplit === -1 || crlfSplit <= lfSplit)) {
    headerEnd = crlfSplit
    delimiter = '\r\n\r\n'
    lineBreak = '\r\n'
  } else if (lfSplit !== -1) {
    headerEnd = lfSplit
    delimiter = '\n\n'
    lineBreak = '\n'
  }

  const headerBlock = headerEnd === -1 ? rawText : rawText.slice(0, headerEnd)
  const bodyBlock = headerEnd === -1 ? '' : rawText.slice(headerEnd + delimiter.length)

  const lines = headerBlock.split(/\r?\n/)
  const redactedSet = new Set<string>()

  const sanitizedLines = lines.map((line, index) => {
    if (index === 0) return line
    const colonIdx = line.indexOf(':')
    if (colonIdx <= 0) return line
    const headerName = line.slice(0, colonIdx).trim()
    if (SENSITIVE_HTTP_HEADERS.has(headerName.toLowerCase())) {
      redactedSet.add(headerName)
      return `${headerName}: [REDACTED]`
    }
    return line
  })

  const rebuiltHeader = sanitizedLines.join(lineBreak)
  const rebuilt = headerEnd === -1 ? rebuiltHeader : `${rebuiltHeader}${delimiter}${bodyBlock}`
  return {
    text: rebuilt,
    redactedHeaders: [...redactedSet],
  }
}

export function decodeAndSanitizeHttpRaw(
  base64Raw: string | null | undefined,
  maxBytes: number,
  redactHeaders: boolean,
): DecodedHttpPayload | undefined {
  if (!base64Raw) return undefined

  const fullBuffer = Buffer.from(base64Raw, 'base64')
  const byteLength = fullBuffer.byteLength
  const truncated = byteLength > maxBytes
  const sliceBuffer = truncated ? fullBuffer.subarray(0, maxBytes) : fullBuffer
  const decodedUtf8 = sliceBuffer.toString('utf8')

  if (!redactHeaders) {
    return {
      text: decodedUtf8,
      byteLength,
      truncated,
      redactedHeaders: [],
    }
  }

  const sanitized = redactRawHttpHeaders(decodedUtf8)
  return {
    text: sanitized.text,
    byteLength,
    truncated,
    redactedHeaders: sanitized.redactedHeaders,
  }
}
