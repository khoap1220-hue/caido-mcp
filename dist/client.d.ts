import type { CaidoConfig } from './config.js';
import type { CaidoConnection, CaidoFilterPreset, CaidoFinding, CaidoHealth, CaidoProject, CaidoRequestRecord, CaidoScope, CaidoViewer, FindingOrderBy, RequestOrderBy, SortOrdering } from './types.js';
export declare class CaidoApiError extends Error {
    readonly statusCode?: number;
    readonly code?: string;
    constructor(message: string, options?: {
        statusCode?: number;
        code?: string;
    });
}
export interface TokenProvider {
    getAccessToken(): Promise<string | undefined>;
    refreshAccessToken?(): Promise<string | undefined>;
}
export interface CaidoClientOptions {
    fetchFn?: typeof globalThis.fetch;
    tokenProvider?: TokenProvider;
}
export interface ListRequestsParams {
    first?: number;
    after?: string;
    filter?: string;
    scopeId?: string;
    orderBy?: RequestOrderBy;
    ordering?: SortOrdering;
    includeRequestRaw?: boolean;
    includeResponseRaw?: boolean;
}
export interface ListFindingsParams {
    first?: number;
    after?: string;
    reporter?: string;
    orderBy?: FindingOrderBy;
    ordering?: SortOrdering;
}
export interface CreateScopeParams {
    name: string;
    allowlist: string[];
    denylist: string[];
}
export interface CreateFindingParams {
    requestId: string;
    title: string;
    reporter: string;
    description?: string;
    dedupeKey?: string;
}
export declare class CaidoClient {
    private readonly config;
    private readonly fetchFn;
    private readonly tokenProvider;
    constructor(config: CaidoConfig, options?: CaidoClientOptions);
    assertConfigured(): void;
    private sanitizeMessage;
    getHealth(): Promise<CaidoHealth>;
    getViewer(): Promise<CaidoViewer>;
    listProjects(): Promise<CaidoProject[]>;
    selectProject(projectId: string): Promise<CaidoProject>;
    listScopes(): Promise<CaidoScope[]>;
    getScope(scopeId: string): Promise<CaidoScope | undefined>;
    createScope(params: CreateScopeParams): Promise<CaidoScope>;
    listFilterPresets(): Promise<CaidoFilterPreset[]>;
    listRequests(params?: ListRequestsParams): Promise<CaidoConnection<CaidoRequestRecord>>;
    getRequest(requestId: string, options?: {
        includeRequestRaw?: boolean;
        includeResponseRaw?: boolean;
    }): Promise<CaidoRequestRecord | undefined>;
    listFindings(params?: ListFindingsParams): Promise<CaidoConnection<CaidoFinding>>;
    getFinding(findingId: string): Promise<CaidoFinding | undefined>;
    createFinding(params: CreateFindingParams): Promise<CaidoFinding>;
    private mapRequestNode;
    private mapFindingNode;
    private toDomainUserError;
    private executeGraphQL;
    private rawFetch;
}
