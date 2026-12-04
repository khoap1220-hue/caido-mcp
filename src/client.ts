import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve } from 'node:path'
import { AuthClient, PATApprover } from '@caido/server-auth'
import type { CaidoConfig } from './config.js'
import { redactSecret } from './config.js'
import {
  CREATE_FINDING_MUTATION,
  CREATE_SCOPE_MUTATION,
  FILTER_PRESETS_QUERY,
  FINDING_QUERY,
  FINDINGS_QUERY,
  PROJECTS_QUERY,
  REQUEST_QUERY,
  REQUESTS_QUERY,
  SCOPE_QUERY,
  SCOPES_QUERY,
  SELECT_PROJECT_MUTATION,
  VIEWER_QUERY,
} from './graphql-documents.js'
import type {
  CaidoConnection,
  CaidoFilterPreset,
  CaidoFinding,
  CaidoHealth,
  CaidoPageInfo,
  CaidoProject,
  CaidoRequestRecord,
  CaidoScope,
  CaidoViewer,
  FindingOrderBy,
  RequestOrderBy,
  SortOrdering,
} from './types.js'
import { decodeAndSanitizeHttpRaw } from './types.js'

export class CaidoApiError extends Error {
  readonly statusCode?: number
  readonly code?: string

  constructor(message: string, options?: { statusCode?: number; code?: string }) {
    super(message)
    this.name = 'CaidoApiError'
    this.statusCode = options?.statusCode
    this.code = options?.code
  }
}

export interface TokenProvider {
  getAccessToken(): Promise<string | undefined>
  refreshAccessToken?(): Promise<string | undefined>
}

interface CachedTokenRecord {
  accessToken: string
  refreshToken?: string
  expiresAt?: string
}

interface GraphQLUserErrorPayload {
  __typename?: string
  code?: string
  id?: string
  name?: string
  terms?: string[]
  permissionReason?: string
  projectReason?: string
  cloudReason?: string
}

interface RawResponseNode {
  id: string
  statusCode: number
  roundtripTime: number
  length: number
  createdAt: string
  raw?: string | null
}

interface RawRequestNode {
  id: string
  host: string
  port: number
  method: string
  path: string
  query: string
  isTls: boolean
  metadata?: { id: string; color?: string | null } | null
  createdAt: string
  raw?: string | null
  response?: RawResponseNode | null
}

interface RawFindingNode {
  id: string
  request: { id: string }
  title: string
  reporter: string
  description?: string | null
  dedupeKey?: string | null
  host: string
  path: string
  hidden: boolean
  createdAt: string
}

class DefaultCaidoTokenProvider implements TokenProvider {
  private accessToken?: string
  private refreshToken?: string
  private expiresAtMs?: number
  private authClient?: AuthClient

  constructor(
    private readonly config: CaidoConfig,
    private readonly fetchFn: typeof globalThis.fetch,
  ) {
    this.accessToken = config.accessToken
  }

  async getAccessToken(): Promise<string | undefined> {
    if (this.config.accessToken) {
      return this.config.accessToken
    }
    if (!this.config.pat) {
      return undefined
    }

    if (this.accessToken && (!this.expiresAtMs || Date.now() + 30_000 < this.expiresAtMs)) {
      return this.accessToken
    }

    const cached = await this.loadCache()
    if (cached) {
      const expMs = cached.expiresAt ? Date.parse(cached.expiresAt) : undefined
      if (!expMs || Number.isNaN(expMs) || Date.now() + 30_000 < expMs) {
        this.accessToken = cached.accessToken
        this.refreshToken = cached.refreshToken
        this.expiresAtMs = expMs
        return this.accessToken
      }
      if (cached.refreshToken) {
        this.refreshToken = cached.refreshToken
        const refreshed = await this.refreshAccessToken()
        if (refreshed) return refreshed
      }
    }

    const client = this.getOrCreateAuthClient()
    const token = await client.startAuthenticationFlow()
    this.accessToken = token.accessToken
    this.refreshToken = token.refreshToken
    this.expiresAtMs = token.expiresAt.getTime()
    await this.saveCache({
      accessToken: token.accessToken,
      refreshToken: token.refreshToken,
      expiresAt: token.expiresAt.toISOString(),
    })
    return this.accessToken
  }

  async refreshAccessToken(): Promise<string | undefined> {
    if (!this.config.pat || !this.refreshToken) {
      return undefined
    }
    try {
      const client = this.getOrCreateAuthClient()
      const refreshed = await client.refreshToken(this.refreshToken)
      this.accessToken = refreshed.accessToken
      this.refreshToken = refreshed.refreshToken
      this.expiresAtMs = refreshed.expiresAt.getTime()
      await this.saveCache({
        accessToken: refreshed.accessToken,
        refreshToken: refreshed.refreshToken,
        expiresAt: refreshed.expiresAt.toISOString(),
      })
      return this.accessToken
    } catch {
      return undefined
    }
  }

  private getOrCreateAuthClient(): AuthClient {
    if (!this.authClient) {
      const approver = new PATApprover({
        pat: this.config.pat!,
        timeout: this.config.timeoutMs,
        fetch: this.fetchFn,
      })
      this.authClient = new AuthClient({
        instanceUrl: this.config.baseUrl,
        approver,
        timeout: this.config.timeoutMs,
        fetch: this.fetchFn,
      })
    }
    return this.authClient
  }

  private resolveCacheFile(): string | undefined {
    if (!this.config.tokenCachePath) return undefined
    return isAbsolute(this.config.tokenCachePath)
      ? this.config.tokenCachePath
      : resolve(process.cwd(), this.config.tokenCachePath)
  }

  private async loadCache(): Promise<CachedTokenRecord | undefined> {
    const filePath = this.resolveCacheFile()
    if (!filePath) return undefined
    try {
      const raw = await readFile(filePath, 'utf8')
      const parsed = JSON.parse(raw) as Partial<CachedTokenRecord>
      if (typeof parsed.accessToken === 'string' && parsed.accessToken.length > 0) {
        return {
          accessToken: parsed.accessToken,
          refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined,
          expiresAt: typeof parsed.expiresAt === 'string' ? parsed.expiresAt : undefined,
        }
      }
      return undefined
    } catch {
      return undefined
    }
  }

  private async saveCache(record: CachedTokenRecord): Promise<void> {
    const filePath = this.resolveCacheFile()
    if (!filePath) return
    try {
      await mkdir(dirname(filePath), { recursive: true })
      await writeFile(filePath, JSON.stringify(record, null, 2), { mode: 0o600 })
    } catch {
      // Non-fatal if cache path is read-only
    }
  }
}

export interface CaidoClientOptions {
  fetchFn?: typeof globalThis.fetch
  tokenProvider?: TokenProvider
}

export interface ListRequestsParams {
  first?: number
  after?: string
  filter?: string
  scopeId?: string
  orderBy?: RequestOrderBy
  ordering?: SortOrdering
  includeRequestRaw?: boolean
  includeResponseRaw?: boolean
}

export interface ListFindingsParams {
  first?: number
  after?: string
  reporter?: string
  orderBy?: FindingOrderBy
  ordering?: SortOrdering
}

export interface CreateScopeParams {
  name: string
  allowlist: string[]
  denylist: string[]
}

export interface CreateFindingParams {
  requestId: string
  title: string
  reporter: string
  description?: string
  dedupeKey?: string
}

export class CaidoClient {
  private readonly fetchFn: typeof globalThis.fetch
  private readonly tokenProvider: TokenProvider

  constructor(
    private readonly config: CaidoConfig,
    options?: CaidoClientOptions,
  ) {
    this.fetchFn = options?.fetchFn ?? globalThis.fetch
    this.tokenProvider = options?.tokenProvider ?? new DefaultCaidoTokenProvider(config, this.fetchFn)
  }

  assertConfigured(): void {
    if (!this.config.pat && !this.config.accessToken && !this.config.allowUnauthenticated) {
      throw new CaidoApiError(
        'Configuration required: set CAIDO_PAT or CAIDO_ACCESS_TOKEN in your MCP client config (or set CAIDO_ALLOW_NO_AUTH=1 for local --no-auth instances).',
        { statusCode: 401, code: 'CONFIG_REQUIRED' },
      )
    }
  }

  private sanitizeMessage(message: string): string {
    let output = message
    for (const secret of [this.config.pat, this.config.accessToken]) {
      if (secret && output.includes(secret)) {
        output = output.split(secret).join(redactSecret(secret))
      }
    }
    return output
  }

  async getHealth(): Promise<CaidoHealth> {
    const url = `${this.config.baseUrl}/health`
    const response = await this.rawFetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })

    if (!response.ok) {
      throw new CaidoApiError(`GET /health failed with HTTP ${response.status}`, {
        statusCode: response.status,
      })
    }

    const body = (await response.json()) as Partial<CaidoHealth>
    return {
      name: String(body.name ?? 'caido'),
      version: String(body.version ?? 'unknown'),
      ready: Boolean(body.ready),
    }
  }

  async getViewer(): Promise<CaidoViewer> {
    const data = await this.executeGraphQL<{
      viewer: {
        __typename: string
        id: string
        profile?: {
          identity?: { email?: string; name?: string }
          subscription?: {
            plan?: { name?: string }
            entitlements?: Array<{ name: string }>
          }
        }
      }
    }>(VIEWER_QUERY)

    const viewer = data.viewer
    return {
      typename: viewer.__typename,
      id: viewer.id,
      email: viewer.profile?.identity?.email,
      name: viewer.profile?.identity?.name,
      plan: viewer.profile?.subscription?.plan?.name,
      entitlements: viewer.profile?.subscription?.entitlements?.map((e) => e.name),
    }
  }

  async listProjects(): Promise<CaidoProject[]> {
    const data = await this.executeGraphQL<{ projects: CaidoProject[] }>(PROJECTS_QUERY)
    return data.projects
  }

  async selectProject(projectId: string): Promise<CaidoProject> {
    const data = await this.executeGraphQL<{
      selectProject: {
        currentProject?: { project: CaidoProject } | null
        error?: GraphQLUserErrorPayload | null
      }
    }>(SELECT_PROJECT_MUTATION, { id: projectId })

    if (data.selectProject.error) {
      throw this.toDomainUserError(data.selectProject.error, 'selectProject')
    }
    const project = data.selectProject.currentProject?.project
    if (!project) {
      throw new CaidoApiError(`selectProject("${projectId}") returned no project`)
    }
    return project
  }

  async listScopes(): Promise<CaidoScope[]> {
    const data = await this.executeGraphQL<{ scopes: CaidoScope[] }>(SCOPES_QUERY)
    return data.scopes
  }

  async getScope(scopeId: string): Promise<CaidoScope | undefined> {
    const data = await this.executeGraphQL<{ scope?: CaidoScope | null }>(SCOPE_QUERY, { id: scopeId })
    return data.scope ?? undefined
  }

  async createScope(params: CreateScopeParams): Promise<CaidoScope> {
    const data = await this.executeGraphQL<{
      createScope: {
        scope?: CaidoScope | null
        error?: GraphQLUserErrorPayload | null
      }
    }>(CREATE_SCOPE_MUTATION, {
      input: {
        name: params.name,
        allowlist: params.allowlist,
        denylist: params.denylist,
      },
    })

    if (data.createScope.error) {
      throw this.toDomainUserError(data.createScope.error, 'createScope')
    }
    if (!data.createScope.scope) {
      throw new CaidoApiError('createScope returned no scope')
    }
    return data.createScope.scope
  }

  async listFilterPresets(): Promise<CaidoFilterPreset[]> {
    const data = await this.executeGraphQL<{
      filterPresets: Array<{
        id: string
        name: string
        alias: string
        clause: { __typename: 'HTTPQL' | 'StreamQL'; code: string }
      }>
    }>(FILTER_PRESETS_QUERY)

    return data.filterPresets.map((preset) => ({
      id: preset.id,
      name: preset.name,
      alias: preset.alias,
      kind: preset.clause.__typename === 'StreamQL' ? 'StreamQL' : 'HTTPQL',
      clause: preset.clause.code,
    }))
  }

  async listRequests(params: ListRequestsParams = {}): Promise<CaidoConnection<CaidoRequestRecord>> {
    const includeRequestRaw = params.includeRequestRaw ?? false
    const includeResponseRaw = params.includeResponseRaw ?? false
    const order =
      params.orderBy || params.ordering
        ? {
            by: params.orderBy ?? 'ID',
            ordering: params.ordering ?? 'DESC',
          }
        : { by: 'ID' as const, ordering: 'DESC' as const }

    const data = await this.executeGraphQL<{
      requests: {
        edges: Array<{ cursor: string; node: RawRequestNode }>
        pageInfo: CaidoPageInfo
      }
    }>(REQUESTS_QUERY, {
      first: params.first ?? 20,
      after: params.after,
      filter: params.filter ? { code: params.filter } : undefined,
      scopeId: params.scopeId,
      order,
      includeRequestRaw,
      includeResponseRaw,
    })

    return {
      items: data.requests.edges.map((edge) => ({
        cursor: edge.cursor,
        node: this.mapRequestNode(edge.node),
      })),
      pageInfo: data.requests.pageInfo,
    }
  }

  async getRequest(
    requestId: string,
    options?: { includeRequestRaw?: boolean; includeResponseRaw?: boolean },
  ): Promise<CaidoRequestRecord | undefined> {
    const data = await this.executeGraphQL<{ request?: RawRequestNode | null }>(REQUEST_QUERY, {
      id: requestId,
      includeRequestRaw: options?.includeRequestRaw ?? true,
      includeResponseRaw: options?.includeResponseRaw ?? true,
    })

    if (!data.request) return undefined
    return this.mapRequestNode(data.request)
  }

  async listFindings(params: ListFindingsParams = {}): Promise<CaidoConnection<CaidoFinding>> {
    const order =
      params.orderBy || params.ordering
        ? {
            by: params.orderBy ?? 'ID',
            ordering: params.ordering ?? 'DESC',
          }
        : undefined

    const data = await this.executeGraphQL<{
      findings: {
        edges: Array<{ cursor: string; node: RawFindingNode }>
        pageInfo: CaidoPageInfo
      }
    }>(FINDINGS_QUERY, {
      first: params.first ?? 25,
      after: params.after,
      filter: params.reporter ? { reporter: params.reporter } : undefined,
      order,
    })

    return {
      items: data.findings.edges.map((edge) => ({
        cursor: edge.cursor,
        node: this.mapFindingNode(edge.node),
      })),
      pageInfo: data.findings.pageInfo,
    }
  }

  async getFinding(findingId: string): Promise<CaidoFinding | undefined> {
    const data = await this.executeGraphQL<{ finding?: RawFindingNode | null }>(FINDING_QUERY, {
      id: findingId,
    })
    if (!data.finding) return undefined
    return this.mapFindingNode(data.finding)
  }

  async createFinding(params: CreateFindingParams): Promise<CaidoFinding> {
    const data = await this.executeGraphQL<{
      createFinding: {
        finding?: RawFindingNode | null
        error?: GraphQLUserErrorPayload | null
      }
    }>(CREATE_FINDING_MUTATION, {
      requestId: params.requestId,
      input: {
        title: params.title,
        reporter: params.reporter,
        description: params.description,
        dedupeKey: params.dedupeKey,
      },
    })

    if (data.createFinding.error) {
      throw this.toDomainUserError(data.createFinding.error, 'createFinding')
    }
    if (!data.createFinding.finding) {
      throw new CaidoApiError('createFinding returned no finding')
    }
    return this.mapFindingNode(data.createFinding.finding)
  }

  private mapRequestNode(node: RawRequestNode): CaidoRequestRecord {
    return {
      id: node.id,
      host: node.host,
      port: node.port,
      method: node.method,
      path: node.path,
      query: node.query,
      isTls: node.isTls,
      color: node.metadata?.color ?? undefined,
      createdAt: node.createdAt,
      raw: decodeAndSanitizeHttpRaw(node.raw, this.config.maxRawBytes, this.config.redactAuthHeaders),
      response: node.response
        ? {
            id: node.response.id,
            statusCode: node.response.statusCode,
            roundtripTimeMs: node.response.roundtripTime,
            length: node.response.length,
            createdAt: node.response.createdAt,
            raw: decodeAndSanitizeHttpRaw(
              node.response.raw,
              this.config.maxRawBytes,
              this.config.redactAuthHeaders,
            ),
          }
        : undefined,
    }
  }

  private mapFindingNode(node: RawFindingNode): CaidoFinding {
    return {
      id: node.id,
      requestId: node.request.id,
      title: node.title,
      reporter: node.reporter,
      description: node.description ?? undefined,
      dedupeKey: node.dedupeKey ?? undefined,
      host: node.host,
      path: node.path,
      hidden: node.hidden,
      createdAt: node.createdAt,
    }
  }

  private toDomainUserError(err: GraphQLUserErrorPayload, operation: string): CaidoApiError {
    const code = err.code ?? err.__typename ?? 'USER_ERROR'
    if (err.__typename === 'UnknownIdUserError') {
      return new CaidoApiError(`${operation} failed: unknown ID "${err.id ?? ''}" (${code})`, { code })
    }
    if (err.__typename === 'InvalidGlobTermsUserError') {
      return new CaidoApiError(
        `${operation} failed: invalid scope glob pattern(s): ${(err.terms ?? []).join(', ')} (${code})`,
        { code },
      )
    }
    if (err.__typename === 'PermissionDeniedUserError') {
      return new CaidoApiError(
        `${operation} denied (${err.permissionReason ?? code}): check token scopes on your Caido instance.`,
        { statusCode: 403, code },
      )
    }
    if (err.__typename === 'ProjectUserError') {
      return new CaidoApiError(`${operation} failed: ${err.projectReason ?? code}`, { code })
    }
    return new CaidoApiError(`${operation} failed with ${err.__typename ?? 'error'} (${code})`, { code })
  }

  private async executeGraphQL<TData>(
    query: string,
    variables?: Record<string, unknown>,
    retried = false,
  ): Promise<TData> {
    const token = await this.tokenProvider.getAccessToken()
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }

    const response = await this.rawFetch(`${this.config.baseUrl}/graphql`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables: variables ?? {} }),
    })

    if (response.status === 401 && !retried && this.tokenProvider.refreshAccessToken) {
      const refreshed = await this.tokenProvider.refreshAccessToken()
      if (refreshed) {
        return this.executeGraphQL<TData>(query, variables, true)
      }
    }

    let payload: {
      data?: TData | null
      errors?: Array<{ message?: string; extensions?: { code?: string; reason?: string } }>
    }
    try {
      payload = (await response.json()) as typeof payload
    } catch {
      throw new CaidoApiError(
        `Caido /graphql returned non-JSON HTTP ${response.status}: verify CAIDO_URL points to a running Caido instance.`,
        { statusCode: response.status },
      )
    }

    if (!response.ok) {
      const firstErr = payload.errors?.[0]
      const code = firstErr?.extensions?.code
      const reason = firstErr?.extensions?.reason
      if (response.status === 401) {
        throw new CaidoApiError(
          'HTTP 401 Unauthorized from Caido /graphql: verify CAIDO_PAT (caido_...) or refresh CAIDO_ACCESS_TOKEN.',
          { statusCode: 401, code: code ?? 'UNAUTHORIZED' },
        )
      }
      if (response.status === 403) {
        throw new CaidoApiError(
          `HTTP 403 Forbidden from Caido /graphql${reason ? ` (${reason})` : ''}: ensure your token grants the required scope.`,
          { statusCode: 403, code: code ?? 'FORBIDDEN' },
        )
      }
      throw new CaidoApiError(
        this.sanitizeMessage(
          `HTTP ${response.status} from Caido /graphql: ${firstErr?.message ?? 'request rejected'}`,
        ),
        { statusCode: response.status, code },
      )
    }

    if (payload.errors && payload.errors.length > 0) {
      const first = payload.errors[0]!
      const code = first.extensions?.code
      const reason = first.extensions?.reason
      if (!retried && (reason === 'INVALID_TOKEN' || code === 'UNAUTHENTICATED') && this.tokenProvider.refreshAccessToken) {
        const refreshed = await this.tokenProvider.refreshAccessToken()
        if (refreshed) {
          return this.executeGraphQL<TData>(query, variables, true)
        }
      }
      throw new CaidoApiError(
        this.sanitizeMessage(
          `Caido GraphQL error${code ? ` [${code}]` : ''}: ${first.message ?? 'operation failed'}`,
        ),
        { code },
      )
    }

    if (!payload.data) {
      throw new CaidoApiError('Caido GraphQL response contained no data')
    }

    return payload.data
  }

  private async rawFetch(url: string, init: RequestInit): Promise<Response> {
    this.assertConfigured()
    try {
      return await this.fetchFn(url, {
        ...init,
        signal: AbortSignal.timeout(this.config.timeoutMs),
      })
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new CaidoApiError(
        this.sanitizeMessage(`Network request to ${this.config.baseUrl} failed: ${detail}`),
      )
    }
  }
}
