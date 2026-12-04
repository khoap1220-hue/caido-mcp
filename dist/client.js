import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { AuthClient, PATApprover } from '@caido/server-auth';
import { redactSecret } from './config.js';
import { CREATE_FINDING_MUTATION, CREATE_SCOPE_MUTATION, FILTER_PRESETS_QUERY, FINDING_QUERY, FINDINGS_QUERY, PROJECTS_QUERY, REQUEST_QUERY, REQUESTS_QUERY, SCOPE_QUERY, SCOPES_QUERY, SELECT_PROJECT_MUTATION, VIEWER_QUERY, } from './graphql-documents.js';
import { decodeAndSanitizeHttpRaw } from './types.js';
export class CaidoApiError extends Error {
    statusCode;
    code;
    constructor(message, options) {
        super(message);
        this.name = 'CaidoApiError';
        this.statusCode = options?.statusCode;
        this.code = options?.code;
    }
}
class DefaultCaidoTokenProvider {
    config;
    fetchFn;
    accessToken;
    refreshToken;
    expiresAtMs;
    authClient;
    constructor(config, fetchFn) {
        this.config = config;
        this.fetchFn = fetchFn;
        this.accessToken = config.accessToken;
    }
    async getAccessToken() {
        if (this.config.accessToken) {
            return this.config.accessToken;
        }
        if (!this.config.pat) {
            return undefined;
        }
        if (this.accessToken && (!this.expiresAtMs || Date.now() + 30_000 < this.expiresAtMs)) {
            return this.accessToken;
        }
        const cached = await this.loadCache();
        if (cached) {
            const expMs = cached.expiresAt ? Date.parse(cached.expiresAt) : undefined;
            if (!expMs || Number.isNaN(expMs) || Date.now() + 30_000 < expMs) {
                this.accessToken = cached.accessToken;
                this.refreshToken = cached.refreshToken;
                this.expiresAtMs = expMs;
                return this.accessToken;
            }
            if (cached.refreshToken) {
                this.refreshToken = cached.refreshToken;
                const refreshed = await this.refreshAccessToken();
                if (refreshed)
                    return refreshed;
            }
        }
        const client = this.getOrCreateAuthClient();
        const token = await client.startAuthenticationFlow();
        this.accessToken = token.accessToken;
        this.refreshToken = token.refreshToken;
        this.expiresAtMs = token.expiresAt.getTime();
        await this.saveCache({
            accessToken: token.accessToken,
            refreshToken: token.refreshToken,
            expiresAt: token.expiresAt.toISOString(),
        });
        return this.accessToken;
    }
    async refreshAccessToken() {
        if (!this.config.pat || !this.refreshToken) {
            return undefined;
        }
        try {
            const client = this.getOrCreateAuthClient();
            const refreshed = await client.refreshToken(this.refreshToken);
            this.accessToken = refreshed.accessToken;
            this.refreshToken = refreshed.refreshToken;
            this.expiresAtMs = refreshed.expiresAt.getTime();
            await this.saveCache({
                accessToken: refreshed.accessToken,
                refreshToken: refreshed.refreshToken,
                expiresAt: refreshed.expiresAt.toISOString(),
            });
            return this.accessToken;
        }
        catch {
            return undefined;
        }
    }
    getOrCreateAuthClient() {
        if (!this.authClient) {
            const approver = new PATApprover({
                pat: this.config.pat,
                timeout: this.config.timeoutMs,
                fetch: this.fetchFn,
            });
            this.authClient = new AuthClient({
                instanceUrl: this.config.baseUrl,
                approver,
                timeout: this.config.timeoutMs,
                fetch: this.fetchFn,
            });
        }
        return this.authClient;
    }
    resolveCacheFile() {
        if (!this.config.tokenCachePath)
            return undefined;
        return isAbsolute(this.config.tokenCachePath)
            ? this.config.tokenCachePath
            : resolve(process.cwd(), this.config.tokenCachePath);
    }
    async loadCache() {
        const filePath = this.resolveCacheFile();
        if (!filePath)
            return undefined;
        try {
            const raw = await readFile(filePath, 'utf8');
            const parsed = JSON.parse(raw);
            if (typeof parsed.accessToken === 'string' && parsed.accessToken.length > 0) {
                return {
                    accessToken: parsed.accessToken,
                    refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined,
                    expiresAt: typeof parsed.expiresAt === 'string' ? parsed.expiresAt : undefined,
                };
            }
            return undefined;
        }
        catch {
            return undefined;
        }
    }
    async saveCache(record) {
        const filePath = this.resolveCacheFile();
        if (!filePath)
            return;
        try {
            await mkdir(dirname(filePath), { recursive: true });
            await writeFile(filePath, JSON.stringify(record, null, 2), { mode: 0o600 });
        }
        catch {
            // Non-fatal if cache path is read-only
        }
    }
}
export class CaidoClient {
    config;
    fetchFn;
    tokenProvider;
    constructor(config, options) {
        this.config = config;
        this.fetchFn = options?.fetchFn ?? globalThis.fetch;
        this.tokenProvider = options?.tokenProvider ?? new DefaultCaidoTokenProvider(config, this.fetchFn);
    }
    assertConfigured() {
        if (!this.config.pat && !this.config.accessToken && !this.config.allowUnauthenticated) {
            throw new CaidoApiError('Configuration required: set CAIDO_PAT or CAIDO_ACCESS_TOKEN in your MCP client config (or set CAIDO_ALLOW_NO_AUTH=1 for local --no-auth instances).', { statusCode: 401, code: 'CONFIG_REQUIRED' });
        }
    }
    sanitizeMessage(message) {
        let output = message;
        for (const secret of [this.config.pat, this.config.accessToken]) {
            if (secret && output.includes(secret)) {
                output = output.split(secret).join(redactSecret(secret));
            }
        }
        return output;
    }
    async getHealth() {
        const url = `${this.config.baseUrl}/health`;
        const response = await this.rawFetch(url, {
            method: 'GET',
            headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
            throw new CaidoApiError(`GET /health failed with HTTP ${response.status}`, {
                statusCode: response.status,
            });
        }
        const body = (await response.json());
        return {
            name: String(body.name ?? 'caido'),
            version: String(body.version ?? 'unknown'),
            ready: Boolean(body.ready),
        };
    }
    async getViewer() {
        const data = await this.executeGraphQL(VIEWER_QUERY);
        const viewer = data.viewer;
        return {
            typename: viewer.__typename,
            id: viewer.id,
            email: viewer.profile?.identity?.email,
            name: viewer.profile?.identity?.name,
            plan: viewer.profile?.subscription?.plan?.name,
            entitlements: viewer.profile?.subscription?.entitlements?.map((e) => e.name),
        };
    }
    async listProjects() {
        const data = await this.executeGraphQL(PROJECTS_QUERY);
        return data.projects;
    }
    async selectProject(projectId) {
        const data = await this.executeGraphQL(SELECT_PROJECT_MUTATION, { id: projectId });
        if (data.selectProject.error) {
            throw this.toDomainUserError(data.selectProject.error, 'selectProject');
        }
        const project = data.selectProject.currentProject?.project;
        if (!project) {
            throw new CaidoApiError(`selectProject("${projectId}") returned no project`);
        }
        return project;
    }
    async listScopes() {
        const data = await this.executeGraphQL(SCOPES_QUERY);
        return data.scopes;
    }
    async getScope(scopeId) {
        const data = await this.executeGraphQL(SCOPE_QUERY, { id: scopeId });
        return data.scope ?? undefined;
    }
    async createScope(params) {
        const data = await this.executeGraphQL(CREATE_SCOPE_MUTATION, {
            input: {
                name: params.name,
                allowlist: params.allowlist,
                denylist: params.denylist,
            },
        });
        if (data.createScope.error) {
            throw this.toDomainUserError(data.createScope.error, 'createScope');
        }
        if (!data.createScope.scope) {
            throw new CaidoApiError('createScope returned no scope');
        }
        return data.createScope.scope;
    }
    async listFilterPresets() {
        const data = await this.executeGraphQL(FILTER_PRESETS_QUERY);
        return data.filterPresets.map((preset) => ({
            id: preset.id,
            name: preset.name,
            alias: preset.alias,
            kind: preset.clause.__typename === 'StreamQL' ? 'StreamQL' : 'HTTPQL',
            clause: preset.clause.code,
        }));
    }
    async listRequests(params = {}) {
        const includeRequestRaw = params.includeRequestRaw ?? false;
        const includeResponseRaw = params.includeResponseRaw ?? false;
        const order = params.orderBy || params.ordering
            ? {
                by: params.orderBy ?? 'ID',
                ordering: params.ordering ?? 'DESC',
            }
            : { by: 'ID', ordering: 'DESC' };
        const data = await this.executeGraphQL(REQUESTS_QUERY, {
            first: params.first ?? 20,
            after: params.after,
            filter: params.filter ? { code: params.filter } : undefined,
            scopeId: params.scopeId,
            order,
            includeRequestRaw,
            includeResponseRaw,
        });
        return {
            items: data.requests.edges.map((edge) => ({
                cursor: edge.cursor,
                node: this.mapRequestNode(edge.node),
            })),
            pageInfo: data.requests.pageInfo,
        };
    }
    async getRequest(requestId, options) {
        const data = await this.executeGraphQL(REQUEST_QUERY, {
            id: requestId,
            includeRequestRaw: options?.includeRequestRaw ?? true,
            includeResponseRaw: options?.includeResponseRaw ?? true,
        });
        if (!data.request)
            return undefined;
        return this.mapRequestNode(data.request);
    }
    async listFindings(params = {}) {
        const order = params.orderBy || params.ordering
            ? {
                by: params.orderBy ?? 'ID',
                ordering: params.ordering ?? 'DESC',
            }
            : undefined;
        const data = await this.executeGraphQL(FINDINGS_QUERY, {
            first: params.first ?? 25,
            after: params.after,
            filter: params.reporter ? { reporter: params.reporter } : undefined,
            order,
        });
        return {
            items: data.findings.edges.map((edge) => ({
                cursor: edge.cursor,
                node: this.mapFindingNode(edge.node),
            })),
            pageInfo: data.findings.pageInfo,
        };
    }
    async getFinding(findingId) {
        const data = await this.executeGraphQL(FINDING_QUERY, {
            id: findingId,
        });
        if (!data.finding)
            return undefined;
        return this.mapFindingNode(data.finding);
    }
    async createFinding(params) {
        const data = await this.executeGraphQL(CREATE_FINDING_MUTATION, {
            requestId: params.requestId,
            input: {
                title: params.title,
                reporter: params.reporter,
                description: params.description,
                dedupeKey: params.dedupeKey,
            },
        });
        if (data.createFinding.error) {
            throw this.toDomainUserError(data.createFinding.error, 'createFinding');
        }
        if (!data.createFinding.finding) {
            throw new CaidoApiError('createFinding returned no finding');
        }
        return this.mapFindingNode(data.createFinding.finding);
    }
    mapRequestNode(node) {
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
                    raw: decodeAndSanitizeHttpRaw(node.response.raw, this.config.maxRawBytes, this.config.redactAuthHeaders),
                }
                : undefined,
        };
    }
    mapFindingNode(node) {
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
        };
    }
    toDomainUserError(err, operation) {
        const code = err.code ?? err.__typename ?? 'USER_ERROR';
        if (err.__typename === 'UnknownIdUserError') {
            return new CaidoApiError(`${operation} failed: unknown ID "${err.id ?? ''}" (${code})`, { code });
        }
        if (err.__typename === 'InvalidGlobTermsUserError') {
            return new CaidoApiError(`${operation} failed: invalid scope glob pattern(s): ${(err.terms ?? []).join(', ')} (${code})`, { code });
        }
        if (err.__typename === 'PermissionDeniedUserError') {
            return new CaidoApiError(`${operation} denied (${err.permissionReason ?? code}): check token scopes on your Caido instance.`, { statusCode: 403, code });
        }
        if (err.__typename === 'ProjectUserError') {
            return new CaidoApiError(`${operation} failed: ${err.projectReason ?? code}`, { code });
        }
        return new CaidoApiError(`${operation} failed with ${err.__typename ?? 'error'} (${code})`, { code });
    }
    async executeGraphQL(query, variables, retried = false) {
        const token = await this.tokenProvider.getAccessToken();
        const headers = {
            'Content-Type': 'application/json',
            Accept: 'application/json',
        };
        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }
        const response = await this.rawFetch(`${this.config.baseUrl}/graphql`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ query, variables: variables ?? {} }),
        });
        if (response.status === 401 && !retried && this.tokenProvider.refreshAccessToken) {
            const refreshed = await this.tokenProvider.refreshAccessToken();
            if (refreshed) {
                return this.executeGraphQL(query, variables, true);
            }
        }
        let payload;
        try {
            payload = (await response.json());
        }
        catch {
            throw new CaidoApiError(`Caido /graphql returned non-JSON HTTP ${response.status}: verify CAIDO_URL points to a running Caido instance.`, { statusCode: response.status });
        }
        if (!response.ok) {
            const firstErr = payload.errors?.[0];
            const code = firstErr?.extensions?.code;
            const reason = firstErr?.extensions?.reason;
            if (response.status === 401) {
                throw new CaidoApiError('HTTP 401 Unauthorized from Caido /graphql: verify CAIDO_PAT (caido_...) or refresh CAIDO_ACCESS_TOKEN.', { statusCode: 401, code: code ?? 'UNAUTHORIZED' });
            }
            if (response.status === 403) {
                throw new CaidoApiError(`HTTP 403 Forbidden from Caido /graphql${reason ? ` (${reason})` : ''}: ensure your token grants the required scope.`, { statusCode: 403, code: code ?? 'FORBIDDEN' });
            }
            throw new CaidoApiError(this.sanitizeMessage(`HTTP ${response.status} from Caido /graphql: ${firstErr?.message ?? 'request rejected'}`), { statusCode: response.status, code });
        }
        if (payload.errors && payload.errors.length > 0) {
            const first = payload.errors[0];
            const code = first.extensions?.code;
            const reason = first.extensions?.reason;
            if (!retried && (reason === 'INVALID_TOKEN' || code === 'UNAUTHENTICATED') && this.tokenProvider.refreshAccessToken) {
                const refreshed = await this.tokenProvider.refreshAccessToken();
                if (refreshed) {
                    return this.executeGraphQL(query, variables, true);
                }
            }
            throw new CaidoApiError(this.sanitizeMessage(`Caido GraphQL error${code ? ` [${code}]` : ''}: ${first.message ?? 'operation failed'}`), { code });
        }
        if (!payload.data) {
            throw new CaidoApiError('Caido GraphQL response contained no data');
        }
        return payload.data;
    }
    async rawFetch(url, init) {
        this.assertConfigured();
        try {
            return await this.fetchFn(url, {
                ...init,
                signal: AbortSignal.timeout(this.config.timeoutMs),
            });
        }
        catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            throw new CaidoApiError(this.sanitizeMessage(`Network request to ${this.config.baseUrl} failed: ${detail}`));
        }
    }
}
//# sourceMappingURL=client.js.map