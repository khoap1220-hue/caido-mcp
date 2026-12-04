import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CaidoClient, type TokenProvider } from '../src/client.js'
import {
  isUnexpandedTemplate,
  loadConfigFromEnv,
  normalizeBaseUrl,
  normalizeSecretToken,
  redactSecret,
  sanitizeEnvValue,
} from '../src/config.js'
import { createCaidoServer, PACKAGE_VERSION, SERVER_VERSION } from '../src/index.js'
import { dispatchToolCall } from '../src/tools.js'
import { decodeAndSanitizeHttpRaw } from '../src/types.js'

const VALID_TOKEN = 'caido_jwt_valid_access_token_9876543210'
const REFRESHED_TOKEN = 'caido_jwt_refreshed_access_token_1122334455'
const EXPIRED_TOKEN = 'caido_jwt_expired_access_token_0000000000'
const FORBIDDEN_TOKEN = 'caido_jwt_readonly_missing_scope_5555555555'

interface RecordedGraphQLCall {
  query: string
  variables: Record<string, unknown>
  authHeader: string | undefined
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? (JSON.parse(raw) as unknown) : undefined
}

const RAW_HTTP_REQUEST_PLAIN = [
  'POST /api/v1/checkout HTTP/1.1',
  'Host: api.acme-saas.example',
  'Authorization: Bearer super_secret_live_customer_jwt',
  'Cookie: sid=live_cookie_abc123',
  'Content-Type: application/json',
  '',
  '{"cartId":"cart_42","coupon":"VIP20"}',
].join('\r\n')

const RAW_HTTP_RESPONSE_PLAIN = [
  'HTTP/1.1 500 Internal Server Error',
  'Content-Type: application/json',
  'Set-Cookie: sid=rotated_cookie_xyz987; HttpOnly',
  '',
  '{"error":"NullPointerException in CheckoutService.applyCoupon"}',
].join('\r\n')

describe('Caido MCP Server — Config, DLP Redaction, GraphQL Contract, Safety Gates & Stdio Handshake', () => {
  let httpServer: HttpServer
  let baseUrl = ''
  let activeProjectId = 'proj_alpha'
  const recordedCalls: RecordedGraphQLCall[] = []

  const scopesStore = [
    {
      id: 'scope_01',
      name: 'Acme Production API',
      allowlist: ['api.acme-saas.example', '*.acme-saas.example'],
      denylist: ['status.acme-saas.example'],
      indexed: true,
    },
  ]

  const findingsStore: Array<{
    id: string
    request: { id: string }
    title: string
    reporter: string
    description: string | null
    dedupeKey: string | null
    host: string
    path: string
    hidden: boolean
    createdAt: string
  }> = [
    {
      id: 'find_01',
      request: { id: '1042' },
      title: 'Unhandled 500 stack trace leak on /api/v1/checkout',
      reporter: 'passive-scanner',
      description: 'Server leaks internal exception class name in JSON error payload.',
      dedupeKey: '500-stack-checkout',
      host: 'api.acme-saas.example',
      path: '/api/v1/checkout',
      hidden: false,
      createdAt: '2026-11-25T14:20:00.000Z',
    },
  ]

  beforeAll(async () => {
    httpServer = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')

      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, {
          name: 'caido',
          version: '0.57.0',
          ready: true,
        })
        return
      }

      if (req.method === 'POST' && url.pathname === '/graphql') {
        const body = (await readJsonBody(req)) as {
          query?: string
          variables?: Record<string, unknown>
        }
        const query = body?.query ?? ''
        const variables = body?.variables ?? {}
        const auth = req.headers.authorization

        recordedCalls.push({
          query,
          variables,
          authHeader: auth,
        })

        const validHeaders = new Set([
          `Bearer ${VALID_TOKEN}`,
          `Bearer ${REFRESHED_TOKEN}`,
          `Bearer ${FORBIDDEN_TOKEN}`,
        ])
        if (!auth || !validHeaders.has(auth)) {
          sendJson(res, 401, {
            errors: [{ message: 'Invalid or expired access token', extensions: { code: 'UNAUTHORIZED', reason: 'INVALID_TOKEN' } }],
          })
          return
        }

        if (query.includes('query Viewer')) {
          sendJson(res, 200, {
            data: {
              viewer: {
                __typename: 'CloudUser',
                id: 'user_01',
                profile: {
                  identity: { email: 'appsec@acme.example', name: 'Acme AppSec Team' },
                  subscription: {
                    plan: { name: 'Team' },
                    entitlements: [{ name: 'workflows' }, { name: 'cloud_projects' }],
                  },
                },
              },
            },
          })
          return
        }

        if (query.includes('query Projects')) {
          sendJson(res, 200, {
            data: {
              projects: [
                {
                  id: 'proj_alpha',
                  name: 'Acme Checkout Audit Q4',
                  path: '/var/lib/caido/projects/proj_alpha',
                  status: activeProjectId === 'proj_alpha' ? 'READY' : 'INACTIVE',
                  temporary: false,
                  createdAt: '2026-11-01T09:00:00.000Z',
                  updatedAt: '2026-11-26T08:00:00.000Z',
                  version: '0.57.0',
                  size: 1_048_576,
                  readOnly: false,
                },
                {
                  id: 'proj_beta',
                  name: 'Acme Mobile Gateway',
                  path: '/var/lib/caido/projects/proj_beta',
                  status: activeProjectId === 'proj_beta' ? 'READY' : 'INACTIVE',
                  temporary: false,
                  createdAt: '2026-11-15T09:00:00.000Z',
                  updatedAt: '2026-11-25T18:00:00.000Z',
                  version: '0.57.0',
                  size: 524_288,
                  readOnly: false,
                },
              ],
            },
          })
          return
        }

        if (query.includes('mutation SelectProject')) {
          if (auth === `Bearer ${FORBIDDEN_TOKEN}`) {
            sendJson(res, 403, {
              errors: [{ message: 'Missing project write scope', extensions: { code: 'FORBIDDEN', reason: 'MISSING_SCOPE' } }],
            })
            return
          }
          const id = String(variables.id ?? '')
          activeProjectId = id
          sendJson(res, 200, {
            data: {
              selectProject: {
                currentProject: {
                  project: {
                    id,
                    name: id === 'proj_beta' ? 'Acme Mobile Gateway' : 'Acme Checkout Audit Q4',
                    path: `/var/lib/caido/projects/${id}`,
                    status: 'READY',
                    temporary: false,
                    createdAt: '2026-11-15T09:00:00.000Z',
                    updatedAt: '2026-11-26T10:00:00.000Z',
                    version: '0.57.0',
                    size: 524_288,
                    readOnly: false,
                  },
                },
                error: null,
              },
            },
          })
          return
        }

        if (query.includes('query Scopes')) {
          sendJson(res, 200, { data: { scopes: scopesStore } })
          return
        }

        if (query.includes('mutation CreateScope')) {
          const input = variables.input as { name: string; allowlist: string[]; denylist: string[] }
          if (input.allowlist.some((term) => term.includes('['))) {
            sendJson(res, 200, {
              data: {
                createScope: {
                  scope: null,
                  error: {
                    __typename: 'InvalidGlobTermsUserError',
                    code: 'INVALID_GLOB_TERMS',
                    terms: input.allowlist,
                  },
                },
              },
            })
            return
          }
          const created = {
            id: `scope_0${scopesStore.length + 1}`,
            name: input.name,
            allowlist: input.allowlist,
            denylist: input.denylist,
            indexed: true,
          }
          scopesStore.push(created)
          sendJson(res, 200, { data: { createScope: { scope: created, error: null } } })
          return
        }

        if (query.includes('query FilterPresets')) {
          sendJson(res, 200, {
            data: {
              filterPresets: [
                {
                  id: ' preset_5xx'.trim(),
                  name: 'Server 5xx Errors',
                  alias: '5xx',
                  clause: {
                    __typename: 'HTTPQL',
                    code: 'resp.code.gte:500',
                  },
                },
              ],
            },
          })
          return
        }

        if (query.includes('query Requests(')) {
          const includeReqRaw = Boolean(variables.includeRequestRaw)
          const includeRespRaw = Boolean(variables.includeResponseRaw)
          const filterObj = variables.filter as { code?: string } | undefined
          const filterCode = filterObj?.code ?? ''

          const allNodes = [
            {
              cursor: 'cur_1042',
              node: {
                id: '1042',
                host: 'api.acme-saas.example',
                port: 443,
                method: 'POST',
                path: '/api/v1/checkout',
                query: 'locale=en',
                isTls: true,
                metadata: { id: 'meta_1042', color: 'red' },
                createdAt: '2026-11-25T14:19:55.000Z',
                raw: includeReqRaw ? Buffer.from(RAW_HTTP_REQUEST_PLAIN, 'utf8').toString('base64') : undefined,
                response: {
                  id: 'resp_1042',
                  statusCode: 500,
                  roundtripTime: 142,
                  length: RAW_HTTP_RESPONSE_PLAIN.length,
                  createdAt: '2026-11-25T14:19:55.142Z',
                  raw: includeRespRaw ? Buffer.from(RAW_HTTP_RESPONSE_PLAIN, 'utf8').toString('base64') : undefined,
                },
              },
            },
            {
              cursor: 'cur_1041',
              node: {
                id: '1041',
                host: 'api.acme-saas.example',
                port: 443,
                method: 'GET',
                path: '/api/v1/catalog',
                query: '',
                isTls: true,
                metadata: { id: 'meta_1041', color: null },
                createdAt: '2026-11-25T14:18:10.000Z',
                raw: undefined,
                response: {
                  id: 'resp_1041',
                  statusCode: 200,
                  roundtripTime: 28,
                  length: 512,
                  createdAt: '2026-11-25T14:18:10.028Z',
                  raw: undefined,
                },
              },
            },
          ]

          const filtered = filterCode.includes('500')
            ? allNodes.filter((e) => e.node.response.statusCode >= 500)
            : allNodes
          const first = Number(variables.first ?? 20)
          const sliced = filtered.slice(0, first)

          sendJson(res, 200, {
            data: {
              requests: {
                edges: sliced,
                pageInfo: {
                  hasNextPage: filtered.length > first,
                  hasPreviousPage: false,
                  startCursor: sliced[0]?.cursor ?? null,
                  endCursor: sliced.at(-1)?.cursor ?? null,
                },
              },
            },
          })
          return
        }

        if (query.includes('query Request(')) {
          const id = String(variables.id ?? '')
          if (id !== '1042') {
            sendJson(res, 200, { data: { request: null } })
            return
          }
          const includeReqRaw = Boolean(variables.includeRequestRaw)
          const includeRespRaw = Boolean(variables.includeResponseRaw)
          sendJson(res, 200, {
            data: {
              request: {
                id: '1042',
                host: 'api.acme-saas.example',
                port: 443,
                method: 'POST',
                path: '/api/v1/checkout',
                query: 'locale=en',
                isTls: true,
                metadata: { id: 'meta_1042', color: 'red' },
                createdAt: '2026-11-25T14:19:55.000Z',
                raw: includeReqRaw ? Buffer.from(RAW_HTTP_REQUEST_PLAIN, 'utf8').toString('base64') : undefined,
                response: {
                  id: 'resp_1042',
                  statusCode: 500,
                  roundtripTime: 142,
                  length: RAW_HTTP_RESPONSE_PLAIN.length,
                  createdAt: '2026-11-25T14:19:55.142Z',
                  raw: includeRespRaw ? Buffer.from(RAW_HTTP_RESPONSE_PLAIN, 'utf8').toString('base64') : undefined,
                },
              },
            },
          })
          return
        }

        if (query.includes('query Findings(')) {
          const filter = variables.filter as { reporter?: string } | undefined
          const matched = filter?.reporter
            ? findingsStore.filter((f) => f.reporter === filter.reporter)
            : findingsStore
          sendJson(res, 200, {
            data: {
              findings: {
                edges: matched.map((node, idx) => ({ cursor: `fcur_${idx + 1}`, node })),
                pageInfo: {
                  hasNextPage: false,
                  hasPreviousPage: false,
                  startCursor: matched.length > 0 ? 'fcur_1' : null,
                  endCursor: matched.length > 0 ? `fcur_${matched.length}` : null,
                },
              },
            },
          })
          return
        }

        if (query.includes('mutation CreateFinding')) {
          const requestId = String(variables.requestId ?? '')
          const input = variables.input as {
            title: string
            reporter: string
            description?: string
            dedupeKey?: string
          }
          const created = {
            id: `find_0${findingsStore.length + 1}`,
            request: { id: requestId },
            title: input.title,
            reporter: input.reporter,
            description: input.description ?? null,
            dedupeKey: input.dedupeKey ?? null,
            host: 'api.acme-saas.example',
            path: '/api/v1/checkout',
            hidden: false,
            createdAt: '2026-11-26T10:30:00.000Z',
          }
          findingsStore.push(created)
          sendJson(res, 200, { data: { createFinding: { finding: created, error: null } } })
          return
        }
      }

      sendJson(res, 404, { error: 'Route not found' })
    })

    await new Promise<void>((resolveListen) => {
      httpServer.listen(0, '127.0.0.1', () => resolveListen())
    })
    const addr = httpServer.address()
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral loopback server')
    }
    expect([8788, 9334, 9335]).not.toContain(addr.port)
    baseUrl = `http://127.0.0.1:${addr.port}`
  })

  afterAll(async () => {
    await new Promise<void>((resolveClose) => {
      httpServer.close(() => resolveClose())
    })
  })

  it('normalizes CAIDO_URL variants, strips Bearer prefixes, and enforces auth requirements', () => {
    expect(normalizeBaseUrl(undefined)).toBe('http://127.0.0.1:8080')
    expect(normalizeBaseUrl('http://localhost:8080/')).toBe('http://localhost:8080')
    expect(normalizeBaseUrl('https://caido.internal.example/graphql')).toBe('https://caido.internal.example')
    expect(() => normalizeBaseUrl('ftp://localhost:8080')).toThrow(/http/i)
    expect(() => normalizeBaseUrl('http://admin:secret@localhost:8080')).toThrow(/credentials/i)

    expect(normalizeSecretToken('Bearer caido_pat_12345', 'CAIDO_PAT')).toBe('caido_pat_12345')
    expect(redactSecret('caido_pat_9876543210abcdef')).toBe('caido_p...[REDACTED]')

    expect(() => loadConfigFromEnv({ CAIDO_URL: 'http://127.0.0.1:8080' })).toThrow(/Authentication required/i)
    const noAuthCfg = loadConfigFromEnv({
      CAIDO_URL: 'http://127.0.0.1:8080',
      CAIDO_ALLOW_NO_AUTH: '1',
    })
    expect(noAuthCfg.allowUnauthenticated).toBe(true)
  })

  it('decodes Base64 HTTP payloads, masks sensitive auth headers by default, and enforces maxRawBytes truncation', () => {
    const encodedReq = Buffer.from(RAW_HTTP_REQUEST_PLAIN, 'utf8').toString('base64')

    const redacted = decodeAndSanitizeHttpRaw(encodedReq, 8192, true)!
    expect(redacted.truncated).toBe(false)
    expect(redacted.redactedHeaders).toEqual(['Authorization', 'Cookie'])
    expect(redacted.text).toContain('Authorization: [REDACTED]')
    expect(redacted.text).toContain('Cookie: [REDACTED]')
    expect(redacted.text).not.toContain('super_secret_live_customer_jwt')
    expect(redacted.text).toContain('{"cartId":"cart_42","coupon":"VIP20"}')

    const unredactedTruncated = decodeAndSanitizeHttpRaw(encodedReq, 64, false)!
    expect(unredactedTruncated.truncated).toBe(true)
    expect(unredactedTruncated.text.length).toBeLessThanOrEqual(64)
  })

  it('queries /health, Viewer, Projects, Scopes, FilterPresets, HTTPQL Requests, and masked Request details', async () => {
    const client = new CaidoClient(
      loadConfigFromEnv({
        CAIDO_URL: baseUrl,
        CAIDO_ACCESS_TOKEN: VALID_TOKEN,
      }),
    )

    const statusRes = await dispatchToolCall(client, false, 'get_instance_status', {})
    expect(statusRes.isError).toBeUndefined()
    expect(statusRes.structuredContent).toMatchObject({
      health: { name: 'caido', version: '0.57.0', ready: true },
      viewer: { typename: 'CloudUser', email: 'appsec@acme.example', plan: 'Team' },
      projectCount: 2,
    })

    const scopesRes = await dispatchToolCall(client, false, 'list_scopes', {})
    expect(scopesRes.structuredContent).toMatchObject({ count: 1 })

    const presetsRes = await dispatchToolCall(client, false, 'list_filter_presets', {})
    expect(presetsRes.structuredContent).toMatchObject({
      count: 1,
      presets: [{ alias: '5xx', kind: 'HTTPQL', clause: 'resp.code.gte:500' }],
    })

    const reqListRes = await dispatchToolCall(client, false, 'list_requests', {
      filter: 'resp.code.gte:500',
      first: 10,
      orderBy: 'RESP_STATUS_CODE',
      ordering: 'DESC',
    })
    expect(reqListRes.isError).toBeUndefined()
    expect(reqListRes.structuredContent).toMatchObject({
      count: 1,
      filter: 'resp.code.gte:500',
    })
    const lastGraphql = recordedCalls.at(-1)!
    expect(lastGraphql.variables).toMatchObject({
      first: 10,
      filter: { code: 'resp.code.gte:500' },
      order: { by: 'RESP_STATUS_CODE', ordering: 'DESC' },
    })

    const reqDetailRes = await dispatchToolCall(client, false, 'get_request', { requestId: '1042' })
    expect(reqDetailRes.isError).toBeUndefined()
    const detailText = reqDetailRes.content[0]?.type === 'text' ? reqDetailRes.content[0].text : ''
    expect(detailText).toContain('Authorization: [REDACTED]')
    expect(detailText).toContain('Set-Cookie: [REDACTED]')
    expect(detailText).not.toContain('super_secret_live_customer_jwt')
    expect(detailText).not.toContain('rotated_cookie_xyz987')
  })

  it('enforces confirm=false dry-run previews, CAIDO_READ_ONLY hard blocks, and confirm=true mutations', async () => {
    const client = new CaidoClient(
      loadConfigFromEnv({
        CAIDO_URL: baseUrl,
        CAIDO_ACCESS_TOKEN: VALID_TOKEN,
      }),
    )

    // 1. Dry-run create_scope
    const scopePreview = await dispatchToolCall(client, false, 'create_scope', {
      name: 'Staging Payments',
      allowlist: ['pay.staging.acme.example'],
    })
    expect(scopePreview.structuredContent).toMatchObject({ dryRun: true, applied: false })
    expect(scopesStore.length).toBe(1)

    // 2. Blocked by CAIDO_READ_ONLY
    const readOnlyBlocked = await dispatchToolCall(client, true, 'create_scope', {
      name: 'Staging Payments',
      allowlist: ['pay.staging.acme.example'],
      confirm: true,
    })
    expect(readOnlyBlocked.isError).toBe(true)
    expect(readOnlyBlocked.content[0]?.type === 'text' && readOnlyBlocked.content[0].text).toContain('CAIDO_READ_ONLY')

    // 3. Confirm=true create_scope + domain glob validation error check
    const badGlob = await dispatchToolCall(client, false, 'create_scope', {
      name: 'Broken Scope',
      allowlist: ['[unclosed-glob'],
      confirm: true,
    })
    expect(badGlob.isError).toBe(true)
    expect(badGlob.content[0]?.type === 'text' && badGlob.content[0].text).toContain('INVALID_GLOB_TERMS')

    const createdScope = await dispatchToolCall(client, false, 'create_scope', {
      name: 'Staging Payments',
      allowlist: ['pay.staging.acme.example'],
      confirm: true,
    })
    expect(createdScope.structuredContent).toMatchObject({
      dryRun: false,
      applied: true,
      scope: { name: 'Staging Payments' },
    })
    expect(scopesStore.length).toBe(2)

    // 4. Dry-run and confirmed create_finding
    const findingPreview = await dispatchToolCall(client, false, 'create_finding', {
      requestId: '1042',
      title: 'Stack trace disclosed in 500 JSON body',
    })
    expect(findingPreview.structuredContent).toMatchObject({ dryRun: true, applied: false })
    expect(findingsStore.length).toBe(1)

    const findingApplied = await dispatchToolCall(client, false, 'create_finding', {
      requestId: '1042',
      title: 'Stack trace disclosed in 500 JSON body',
      reporter: 'caido-mcp',
      confirm: true,
    })
    expect(findingApplied.structuredContent).toMatchObject({
      dryRun: false,
      applied: true,
      finding: { title: 'Stack trace disclosed in 500 JSON body', reporter: 'caido-mcp' },
    })
    expect(findingsStore.length).toBe(2)

    // 5. select_project dry-run and confirm=true
    const projPreview = await dispatchToolCall(client, false, 'select_project', { projectId: 'proj_beta' })
    expect(projPreview.structuredContent).toMatchObject({ dryRun: true, applied: false })
    expect(activeProjectId).toBe('proj_alpha')

    const projApplied = await dispatchToolCall(client, false, 'select_project', {
      projectId: 'proj_beta',
      confirm: true,
    })
    expect(projApplied.structuredContent).toMatchObject({
      dryRun: false,
      applied: true,
      project: { id: 'proj_beta' },
    })
    expect(activeProjectId).toBe('proj_beta')
  })

  it('automatically refreshes expired PAT tokens on 401 and redacts secrets from 401/403 error messages', async () => {
    let currentTok = EXPIRED_TOKEN
    let refreshCount = 0
    const refreshableProvider: TokenProvider = {
      async getAccessToken() {
        return currentTok
      },
      async refreshAccessToken() {
        refreshCount += 1
        currentTok = REFRESHED_TOKEN
        return currentTok
      },
    }

    const refreshingClient = new CaidoClient(
      loadConfigFromEnv({
        CAIDO_URL: baseUrl,
        CAIDO_PAT: 'caido_pat_test_refresh_flow_123456',
      }),
      { tokenProvider: refreshableProvider },
    )

    const projects = await refreshingClient.listProjects()
    expect(refreshCount).toBe(1)
    expect(projects).toHaveLength(2)

    const invalidSecret = 'caido_secret_revoked_token_never_echo_me_999999'
    const badClient = new CaidoClient(
      loadConfigFromEnv({
        CAIDO_URL: baseUrl,
        CAIDO_ACCESS_TOKEN: invalidSecret,
      }),
    )
    const unauth = await dispatchToolCall(badClient, false, 'list_projects', {})
    expect(unauth.isError).toBe(true)
    const unauthMsg = unauth.content[0]?.type === 'text' ? unauth.content[0].text : ''
    expect(unauthMsg).toContain('HTTP 401')
    expect(unauthMsg).not.toContain(invalidSecret)

    const forbiddenClient = new CaidoClient(
      loadConfigFromEnv({
        CAIDO_URL: baseUrl,
        CAIDO_ACCESS_TOKEN: FORBIDDEN_TOKEN,
      }),
    )
    const forbidden = await dispatchToolCall(forbiddenClient, false, 'select_project', {
      projectId: 'proj_alpha',
      confirm: true,
    })
    expect(forbidden.isError).toBe(true)
    const forbiddenMsg = forbidden.content[0]?.type === 'text' ? forbidden.content[0].text : ''
    expect(forbiddenMsg).toContain('HTTP 403')
    expect(forbiddenMsg).toContain('MISSING_SCOPE')
  })

  it('completes a real stdio MCP handshake (tools/list + tools/call + CAIDO_READ_ONLY=1) over compiled dist/cli.js', async () => {
    const cliEntry = resolve(process.cwd(), 'dist', 'cli.js')
    expect(existsSync(cliEntry), 'Run `npm run build` before `npm test` so dist/cli.js exists').toBe(true)

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cliEntry],
      env: {
        ...(process.env as Record<string, string>),
        CAIDO_URL: baseUrl,
        CAIDO_ACCESS_TOKEN: VALID_TOKEN,
        CAIDO_READ_ONLY: '0',
      },
      stderr: 'pipe',
    })

    const mcpClient = new Client({ name: 'caido-mcp-e2e-test', version: '0.1.0' })
    await mcpClient.connect(transport)

    try {
      const listed = await mcpClient.listTools()
      expect(listed.tools).toHaveLength(10)

      const statusCall = await mcpClient.callTool({
        name: 'get_instance_status',
        arguments: {},
      })
      expect(statusCall.isError).toBeFalsy()
      const firstBlock = (statusCall.content as Array<{ type: string; text?: string }>)[0]
      expect(firstBlock?.text).toContain('Caido 0.57.0')

      const findingsCall = await mcpClient.callTool({
        name: 'list_findings',
        arguments: { reporter: 'caido-mcp' },
      })
      expect(findingsCall.isError).toBeFalsy()
      const findingBlock = (findingsCall.content as Array<{ type: string; text?: string }>)[0]
      expect(findingBlock?.text).toContain('Stack trace disclosed')
    } finally {
      await mcpClient.close()
    }

    // Verify CAIDO_READ_ONLY=1 over stdio wire omits write tools
    const roTransport = new StdioClientTransport({
      command: process.execPath,
      args: [cliEntry],
      env: {
        ...(process.env as Record<string, string>),
        CAIDO_URL: baseUrl,
        CAIDO_ACCESS_TOKEN: VALID_TOKEN,
        CAIDO_READ_ONLY: '1',
      },
      stderr: 'pipe',
    })
    const roClient = new Client({ name: 'caido-mcp-ro-e2e-test', version: '0.1.0' })
    await roClient.connect(roTransport)
    try {
      const roListed = await roClient.listTools()
      expect(roListed.tools.map((t) => t.name)).toEqual([
        'get_instance_status',
        'list_projects',
        'list_scopes',
        'list_filter_presets',
        'list_requests',
        'get_request',
        'list_findings',
      ])
    } finally {
      await roClient.close()
    }
  })

  it('sanitizes unexpanded ${user_config.*} templates and completes 0-env stdio tools/list in <100ms', async () => {
    expect(isUnexpandedTemplate('${user_config.caido_url}')).toBe(true)
    expect(isUnexpandedTemplate('${CAIDO_URL}')).toBe(true)
    expect(sanitizeEnvValue('${user_config.caido_pat}')).toBeUndefined()
    expect(normalizeBaseUrl('${user_config.caido_url}')).toBe('http://127.0.0.1:8080')
    expect(normalizeSecretToken('${user_config.caido_pat}', 'CAIDO_PAT')).toBeUndefined()

    const lazyCfg = loadConfigFromEnv(
      {
        CAIDO_URL: '${user_config.caido_url}',
        CAIDO_PAT: '${user_config.caido_pat}',
        CAIDO_ACCESS_TOKEN: '${user_config.caido_access_token}',
        CAIDO_READ_ONLY: '${user_config.caido_read_only}',
      },
      { allowMissingAuth: true },
    )
    expect(lazyCfg.baseUrl).toBe('http://127.0.0.1:8080')
    expect(lazyCfg.pat).toBeUndefined()
    expect(lazyCfg.accessToken).toBeUndefined()

    const lazyClient = new CaidoClient(lazyCfg)
    const lazyErr = await dispatchToolCall(lazyClient, false, 'list_projects', {})
    expect(lazyErr.isError).toBe(true)
    expect(lazyErr.content[0]?.type === 'text' && lazyErr.content[0].text).toContain(
      'Configuration required: set CAIDO_PAT or CAIDO_ACCESS_TOKEN',
    )

    const cliEntry = resolve(process.cwd(), 'dist', 'cli.js')
    expect(existsSync(cliEntry)).toBe(true)

    async function probeStdioToolsList(extraEnv: Record<string, string>): Promise<{ tools: string[]; rpcMs: number }> {
      const cleanEnv: Record<string, string> = {}
      for (const key of ['PATH', 'Path', 'SystemRoot', 'HOME', 'USERPROFILE', 'TMP', 'TEMP']) {
        const val = process.env[key]
        if (val !== undefined) cleanEnv[key] = val
      }

      const child = spawn(process.execPath, [cliEntry], {
        env: { ...cleanEnv, ...extraEnv },
        stdio: ['pipe', 'pipe', 'pipe'],
      })

      return await new Promise((resolveProbe, rejectProbe) => {
        let stdoutBuf = ''
        let stderrBuf = ''
        let rpcStartMs = 0

        const timer = setTimeout(() => {
          child.kill()
          rejectProbe(new Error(`Timed out waiting for stdio tools/list: ${stderrBuf}`))
        }, 5000)

        child.stderr.on('data', (chunk: Buffer) => {
          stderrBuf += chunk.toString('utf8')
        })

        child.on('error', (err) => {
          clearTimeout(timer)
          rejectProbe(err)
        })

        child.on('exit', (code) => {
          if (code !== null && code !== 0) {
            clearTimeout(timer)
            rejectProbe(new Error(`CLI exited with ${code}: ${stderrBuf}`))
          }
        })

        child.stdout.on('data', (chunk: Buffer) => {
          stdoutBuf += chunk.toString('utf8')
          const lines = stdoutBuf.split('\n')
          stdoutBuf = lines.pop() ?? ''

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed) continue
            const msg = JSON.parse(trimmed) as { id?: number; result?: { tools?: Array<{ name: string }> } }
            if (msg.id === 0) {
              rpcStartMs = performance.now()
              child.stdin.write(
                `${JSON.stringify({
                  jsonrpc: '2.0',
                  id: 1,
                  method: 'initialize',
                  params: {
                    protocolVersion: '2024-11-05',
                    capabilities: {},
                    clientInfo: { name: 'zero-env-probe', version: '0.1.1' },
                  },
                })}\n` +
                  `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n` +
                  `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`,
              )
            } else if (msg.id === 2) {
              const rpcMs = performance.now() - rpcStartMs
              clearTimeout(timer)
              child.stdin.end()
              child.kill()
              resolveProbe({
                tools: (msg.result?.tools ?? []).map((t) => t.name),
                rpcMs,
              })
              return
            }
          }
        })

        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'ping' })}\n`)
      })
    }

    const zeroEnv = await probeStdioToolsList({})
    expect(zeroEnv.tools).toHaveLength(10)
    expect(zeroEnv.rpcMs).toBeLessThan(100)

    const unexpandedEnv = await probeStdioToolsList({
      CAIDO_URL: '${user_config.caido_url}',
      CAIDO_PAT: '${user_config.caido_pat}',
    })
    expect(unexpandedEnv.tools).toHaveLength(10)
    expect(unexpandedEnv.rpcMs).toBeLessThan(100)
  })

  it('serves MCP slash-prompts (prompts/list + prompts/get + validation) over both InMemory and stdio', async () => {
    expect(SERVER_VERSION).toBe('0.1.2')
    expect(PACKAGE_VERSION).toBe('0.1.2')

    const server = createCaidoServer({
      config: loadConfigFromEnv(
        {
          CAIDO_URL: '${user_config.caido_url}',
          CAIDO_PAT: '${user_config.caido_pat}',
        },
        { allowMissingAuth: true },
      ),
    })
    const memClient = new Client({ name: 'caido-prompt-test', version: '0.1.2' })
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(serverTransport), memClient.connect(clientTransport)])

    try {
      const listedPrompts = await memClient.listPrompts()
      expect(listedPrompts.prompts.map((p) => p.name)).toEqual([
        'triage-high-severity-findings',
        'hunt-auth-bypass-httpql',
      ])

      const triagePrompt = await memClient.getPrompt({
        name: 'triage-high-severity-findings',
        arguments: { reporter: 'caido-mcp', limit: '15' },
      })
      const triageText =
        triagePrompt.messages[0]?.content.type === 'text' ? triagePrompt.messages[0].content.text : ''
      expect(triageText).toContain('list_findings')
      expect(triageText).toContain('reporter="caido-mcp"')

      const huntPrompt = await memClient.getPrompt({
        name: 'hunt-auth-bypass-httpql',
        arguments: { target_host: 'api.acme-saas.example', scope_id: 'scope_01' },
      })
      const huntText =
        huntPrompt.messages[0]?.content.type === 'text' ? huntPrompt.messages[0].content.text : ''
      expect(huntText).toContain('api.acme-saas.example')
      expect(huntText).toContain('scope_01')

      await expect(
        memClient.getPrompt({
          name: 'hunt-auth-bypass-httpql',
          arguments: {},
        }),
      ).rejects.toThrow(/target_host/i)

      await expect(
        memClient.getPrompt({
          name: 'non-existent-prompt',
          arguments: {},
        }),
      ).rejects.toThrow(/Unknown prompt/i)
    } finally {
      await memClient.close()
      await server.close()
    }

    const cliEntry = resolve(process.cwd(), 'dist', 'cli.js')
    const stdioTransport = new StdioClientTransport({
      command: process.execPath,
      args: [cliEntry],
      env: {
        ...(process.env as Record<string, string>),
        CAIDO_URL: '${user_config.caido_url}',
        CAIDO_PAT: '${user_config.caido_pat}',
      },
      stderr: 'pipe',
    })
    const stdioClient = new Client({ name: 'caido-stdio-prompt-test', version: '0.1.2' })
    await stdioClient.connect(stdioTransport)
    try {
      const stdioPrompts = await stdioClient.listPrompts()
      expect(stdioPrompts.prompts.map((p) => p.name)).toEqual([
        'triage-high-severity-findings',
        'hunt-auth-bypass-httpql',
      ])
      const stdioTriage = await stdioClient.getPrompt({ name: 'triage-high-severity-findings' })
      expect(stdioTriage.messages).toHaveLength(1)
    } finally {
      await stdioClient.close()
    }
  })
})
