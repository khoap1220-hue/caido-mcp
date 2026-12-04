export interface CaidoConfig {
    /** Normalized Caido instance base URL without trailing slash (default: `http://127.0.0.1:8080`) */
    baseUrl: string;
    /** Caido Personal Access Token (`caido_...`) for automatic device-flow exchange via `@caido/server-auth` */
    pat?: string;
    /** Static or session Bearer access token (`Authorization: Bearer <token>`) */
    accessToken?: string;
    /** Optional file path to cache PAT-exchanged access/refresh tokens (`0600` permissions) */
    tokenCachePath?: string;
    /** Allow connecting without credentials when Caido is started with `--no-auth` */
    allowUnauthenticated: boolean;
    /** When true, mutating tools are omitted from `tools/list` and rejected by `tools/call` */
    readOnly: boolean;
    /** When true (default), masks Cookie / Authorization / API-key headers in decoded raw HTTP payloads */
    redactAuthHeaders: boolean;
    /** Maximum bytes decoded per raw HTTP request/response payload (default: `8192`) */
    maxRawBytes: number;
    /** Per-request HTTP timeout in milliseconds (default: `15000`) */
    timeoutMs: number;
}
export declare const DEFAULT_CAIDO_URL = "http://127.0.0.1:8080";
export interface LoadCaidoConfigOptions {
    allowMissingAuth?: boolean;
}
export declare function isUnexpandedTemplate(rawValue: string): boolean;
export declare function sanitizeEnvValue(rawValue: string | undefined): string | undefined;
export declare function redactSecret(rawSecret: string): string;
export declare function normalizeBaseUrl(rawUrl: string | undefined): string;
export declare function normalizeSecretToken(rawToken: string | undefined, envName: string): string | undefined;
export declare function parseBooleanFlag(rawValue: string | undefined, defaultValue: boolean): boolean;
export declare function loadConfigFromEnv(env?: NodeJS.ProcessEnv, options?: LoadCaidoConfigOptions): CaidoConfig;
