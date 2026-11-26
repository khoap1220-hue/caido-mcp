export interface CaidoHealth {
    name: string;
    version: string;
    ready: boolean;
}
export interface CaidoViewer {
    typename: 'CloudUser' | 'GuestUser' | 'ScriptUser' | string;
    id: string;
    email?: string;
    name?: string;
    plan?: string;
    entitlements?: string[];
}
export interface CaidoProject {
    id: string;
    name: string;
    path: string;
    status: string;
    temporary: boolean;
    readOnly: boolean;
    size: number;
    version: string;
    createdAt: string;
    updatedAt: string;
}
export interface CaidoScope {
    id: string;
    name: string;
    allowlist: string[];
    denylist: string[];
    indexed: boolean;
}
export interface CaidoFilterPreset {
    id: string;
    name: string;
    alias: string;
    kind: 'HTTPQL' | 'StreamQL';
    clause: string;
}
export interface DecodedHttpPayload {
    text: string;
    byteLength: number;
    truncated: boolean;
    redactedHeaders: string[];
}
export interface CaidoResponseRecord {
    id: string;
    statusCode: number;
    roundtripTimeMs: number;
    length: number;
    createdAt: string;
    raw?: DecodedHttpPayload;
}
export interface CaidoRequestRecord {
    id: string;
    host: string;
    port: number;
    method: string;
    path: string;
    query: string;
    isTls: boolean;
    color?: string;
    createdAt: string;
    raw?: DecodedHttpPayload;
    response?: CaidoResponseRecord;
}
export interface CaidoFinding {
    id: string;
    requestId: string;
    title: string;
    reporter: string;
    description?: string;
    dedupeKey?: string;
    host: string;
    path: string;
    hidden: boolean;
    createdAt: string;
}
export interface CaidoPageInfo {
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    startCursor: string | null;
    endCursor: string | null;
}
export interface CaidoConnection<TNode> {
    items: Array<{
        cursor: string;
        node: TNode;
    }>;
    pageInfo: CaidoPageInfo;
}
export type RequestOrderBy = 'CREATED_AT' | 'FILE_EXTENSION' | 'HOST' | 'ID' | 'METHOD' | 'PATH' | 'QUERY' | 'RESP_LENGTH' | 'RESP_ROUNDTRIP_TIME' | 'RESP_STATUS_CODE' | 'SOURCE';
export type FindingOrderBy = 'CREATED_AT' | 'HOST' | 'ID' | 'PATH' | 'REPORTER' | 'TITLE';
export type SortOrdering = 'ASC' | 'DESC';
export declare function redactRawHttpHeaders(rawText: string): {
    text: string;
    redactedHeaders: string[];
};
export declare function decodeAndSanitizeHttpRaw(base64Raw: string | null | undefined, maxBytes: number, redactHeaders: boolean): DecodedHttpPayload | undefined;
