export const SERVER_NAME = 'caido-mcp';
export const SERVER_VERSION = '0.1.2';
export const SUPPORTED_PROTOCOL_VERSIONS = [
    '2025-11-25',
    '2025-06-18',
    '2025-03-26',
    '2024-11-05',
    '2024-10-07',
];
export const LATEST_PROTOCOL_VERSION = '2025-11-25';
export const REQUEST_ORDER_ENUM = [
    'CREATED_AT',
    'FILE_EXTENSION',
    'HOST',
    'ID',
    'METHOD',
    'PATH',
    'QUERY',
    'RESP_LENGTH',
    'RESP_ROUNDTRIP_TIME',
    'RESP_STATUS_CODE',
    'SOURCE',
];
export const FINDING_ORDER_ENUM = ['CREATED_AT', 'HOST', 'ID', 'PATH', 'REPORTER', 'TITLE'];
export const ORDERING_ENUM = ['ASC', 'DESC'];
export const ALL_TOOL_DEFINITIONS = [
    {
        writeOperation: false,
        tool: {
            name: 'get_instance_status',
            description: 'Check Caido instance health, version, readiness, authenticated viewer profile/plan, and total workspace projects.',
            inputSchema: {
                type: 'object',
                properties: {},
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: false,
        tool: {
            name: 'list_projects',
            description: 'List all Caido workspace projects with their IDs, status, size in bytes, version, and read-only state.',
            inputSchema: {
                type: 'object',
                properties: {},
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: true,
        tool: {
            name: 'select_project',
            description: 'Switch the active Caido project by ID. Defaults to confirm=false (dry-run preview) before changing workspace state.',
            inputSchema: {
                type: 'object',
                properties: {
                    projectId: {
                        type: 'string',
                        minLength: 1,
                        description: 'Target Caido project ID from list_projects.',
                    },
                    confirm: {
                        type: 'boolean',
                        description: 'Set to true to switch the active project; omit or false for a dry-run preview.',
                    },
                },
                required: ['projectId'],
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: false,
        tool: {
            name: 'list_scopes',
            description: 'List all target scopes configured in the active Caido project, including allowlist and denylist glob patterns.',
            inputSchema: {
                type: 'object',
                properties: {},
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: true,
        tool: {
            name: 'create_scope',
            description: 'Create a new target scope with allowlist and denylist host/glob rules. Defaults to confirm=false (dry-run preview).',
            inputSchema: {
                type: 'object',
                properties: {
                    name: {
                        type: 'string',
                        minLength: 1,
                        maxLength: 128,
                        description: 'Human-readable scope name (e.g. "Staging API").',
                    },
                    allowlist: {
                        type: 'array',
                        items: { type: 'string', minLength: 1 },
                        minItems: 1,
                        description: 'In-scope host or glob patterns (e.g. ["*.staging.example.com"]).',
                    },
                    denylist: {
                        type: 'array',
                        items: { type: 'string', minLength: 1 },
                        description: 'Out-of-scope host or glob patterns (e.g. ["auth.staging.example.com"]).',
                    },
                    confirm: {
                        type: 'boolean',
                        description: 'Set to true to create the scope; omit or false for a dry-run preview.',
                    },
                },
                required: ['name', 'allowlist'],
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: false,
        tool: {
            name: 'list_filter_presets',
            description: 'List saved HTTPQL and StreamQL filter presets in Caido with their IDs, names, aliases, and query clauses.',
            inputSchema: {
                type: 'object',
                properties: {},
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: false,
        tool: {
            name: 'list_requests',
            description: 'Search captured HTTP traffic history in Caido using HTTPQL filters, optional scopeId, cursor pagination, and sort order.',
            inputSchema: {
                type: 'object',
                properties: {
                    filter: {
                        type: 'string',
                        minLength: 1,
                        description: 'Optional Caido HTTPQL expression (e.g. \'req.method.eq:"POST" AND resp.code.gte:400\').',
                    },
                    scopeId: {
                        type: 'string',
                        minLength: 1,
                        description: 'Optional Caido scope ID to restrict results.',
                    },
                    first: {
                        type: 'integer',
                        minimum: 1,
                        maximum: 100,
                        description: 'Page size between 1 and 100 (default: 20).',
                    },
                    after: {
                        type: 'string',
                        minLength: 1,
                        description: 'Pagination cursor from a previous list_requests response.',
                    },
                    orderBy: {
                        type: 'string',
                        enum: [...REQUEST_ORDER_ENUM],
                        description: 'Sort field (default: ID).',
                    },
                    ordering: {
                        type: 'string',
                        enum: [...ORDERING_ENUM],
                        description: 'Sort direction ASC or DESC (default: DESC).',
                    },
                    includeRequestRaw: {
                        type: 'boolean',
                        description: 'Include decoded raw HTTP request payloads on each row (default: false).',
                    },
                    includeResponseRaw: {
                        type: 'boolean',
                        description: 'Include decoded raw HTTP response payloads on each row (default: false).',
                    },
                },
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: false,
        tool: {
            name: 'get_request',
            description: 'Fetch a captured HTTP request and its paired response by Caido request ID, with Base64 decoding and sensitive header redaction.',
            inputSchema: {
                type: 'object',
                properties: {
                    requestId: {
                        type: 'string',
                        minLength: 1,
                        description: 'Caido request ID to inspect.',
                    },
                    includeRequestRaw: {
                        type: 'boolean',
                        description: 'Include decoded raw HTTP request headers and body (default: true).',
                    },
                    includeResponseRaw: {
                        type: 'boolean',
                        description: 'Include decoded raw HTTP response headers and body (default: true).',
                    },
                },
                required: ['requestId'],
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: false,
        tool: {
            name: 'list_findings',
            description: 'List security findings recorded in the active Caido project with cursor pagination, optional reporter filter, and ordering.',
            inputSchema: {
                type: 'object',
                properties: {
                    reporter: {
                        type: 'string',
                        minLength: 1,
                        description: 'Optional reporter name filter (e.g. "caido-mcp" or scanner plugin name).',
                    },
                    first: {
                        type: 'integer',
                        minimum: 1,
                        maximum: 100,
                        description: 'Page size between 1 and 100 (default: 25).',
                    },
                    after: {
                        type: 'string',
                        minLength: 1,
                        description: 'Pagination cursor from a previous list_findings response.',
                    },
                    orderBy: {
                        type: 'string',
                        enum: [...FINDING_ORDER_ENUM],
                        description: 'Sort field (default: ID).',
                    },
                    ordering: {
                        type: 'string',
                        enum: [...ORDERING_ENUM],
                        description: 'Sort direction ASC or DESC (default: DESC).',
                    },
                },
                additionalProperties: false,
            },
        },
    },
    {
        writeOperation: true,
        tool: {
            name: 'create_finding',
            description: 'Attach a structured security finding to a captured Caido request ID. Defaults to confirm=false (dry-run preview).',
            inputSchema: {
                type: 'object',
                properties: {
                    requestId: {
                        type: 'string',
                        minLength: 1,
                        description: 'Caido request ID associated with this finding.',
                    },
                    title: {
                        type: 'string',
                        minLength: 1,
                        maxLength: 256,
                        description: 'Concise finding title (e.g. "Missing Strict-Transport-Security header").',
                    },
                    reporter: {
                        type: 'string',
                        minLength: 1,
                        maxLength: 128,
                        description: 'Reporter identifier (default: "caido-mcp").',
                    },
                    description: {
                        type: 'string',
                        maxLength: 16384,
                        description: 'Markdown evidence, impact summary, and remediation guidance.',
                    },
                    dedupeKey: {
                        type: 'string',
                        minLength: 1,
                        maxLength: 256,
                        description: 'Optional deterministic deduplication key.',
                    },
                    confirm: {
                        type: 'boolean',
                        description: 'Set to true to persist the finding in Caido; omit or false for a dry-run preview.',
                    },
                },
                required: ['requestId', 'title'],
                additionalProperties: false,
            },
        },
    },
];
export function getEnabledToolDefinitions(readOnly) {
    return readOnly
        ? ALL_TOOL_DEFINITIONS.filter((entry) => !entry.writeOperation)
        : [...ALL_TOOL_DEFINITIONS];
}
export class CaidoPromptError extends Error {
    constructor(message) {
        super(message);
        this.name = 'CaidoPromptError';
    }
}
export const CAIDO_PROMPT_DEFINITIONS = [
    {
        name: 'triage-high-severity-findings',
        description: 'Triage security findings in the active Caido project, inspect redacted HTTP requests/responses, and rank exploitable issues.',
        arguments: [
            {
                name: 'reporter',
                description: 'Optional scanner or reporter filter (for example "caido-mcp" or "passive-scanner").',
                required: false,
            },
            {
                name: 'limit',
                description: 'Maximum number of findings to inspect (default: "25").',
                required: false,
            },
        ],
    },
    {
        name: 'hunt-auth-bypass-httpql',
        description: 'Search captured Caido traffic with targeted HTTPQL filters to uncover broken access control, IDORs, and unauthenticated mutations.',
        arguments: [
            {
                name: 'target_host',
                description: 'In-scope hostname or domain pattern (for example "api.staging.example.com").',
                required: true,
            },
            {
                name: 'scope_id',
                description: 'Optional Caido scope ID to bound HTTPQL queries.',
                required: false,
            },
        ],
    },
];
function normalizePromptArg(rawArgs, key) {
    const val = rawArgs?.[key];
    if (typeof val !== 'string')
        return undefined;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}
export function getCaidoPromptResult(name, rawArgs) {
    if (name === 'triage-high-severity-findings') {
        const reporter = normalizePromptArg(rawArgs, 'reporter');
        const limit = normalizePromptArg(rawArgs, 'limit') ?? '25';
        const reporterClause = reporter ? ` filtered by reporter="${reporter}"` : ' across all reporters';
        return {
            description: 'AppSec triage workflow over active Caido project findings and captured HTTP request/response pairs.',
            messages: [
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: [
                            'Run a structured AppSec finding triage in the active Caido workspace:',
                            '1. Call `get_instance_status` to confirm the active project and readiness.',
                            `2. Call \`list_findings\` with first=${limit}${reporterClause} ordered by CREATED_AT DESC.`,
                            '3. For each distinct finding pattern, call `get_request` on the linked `requestId` to verify concrete HTTP evidence (preserving sensitive header redaction).',
                            '4. Deduplicate noisy scanner alerts and output a prioritized table ranking exploitable severity, root cause, affected endpoint, and remediation.',
                        ].join('\n'),
                    },
                },
            ],
        };
    }
    if (name === 'hunt-auth-bypass-httpql') {
        const targetHost = normalizePromptArg(rawArgs, 'target_host');
        if (!targetHost) {
            throw new CaidoPromptError('Missing required argument "target_host" for prompt "hunt-auth-bypass-httpql".');
        }
        const scopeId = normalizePromptArg(rawArgs, 'scope_id');
        const scopeClause = scopeId ? ` with scopeId="${scopeId}"` : '';
        return {
            description: `Targeted HTTPQL broken-access-control hunt against ${targetHost}.`,
            messages: [
                {
                    role: 'user',
                    content: {
                        type: 'text',
                        text: [
                            `Hunt for broken access control and authentication bypasses on "${targetHost}" in Caido:`,
                            '1. Call `list_scopes` and `list_filter_presets` to confirm target boundaries.',
                            `2. Call \`list_requests\`${scopeClause} with HTTPQL \`req.host.cont:"${targetHost}" AND (req.method.eq:"POST" OR req.method.eq:"PUT" OR req.method.eq:"PATCH" OR req.method.eq:"DELETE") AND resp.code.gte:200 AND resp.code.lt:300\`.`,
                            `3. Also query \`req.host.cont:"${targetHost}" AND resp.code.gte:500\` to catch unhandled auth middleware exceptions.`,
                            '4. Inspect candidate traffic via `get_request` and preview confirmed issues using `create_finding` with `confirm=false` before persisting.',
                        ].join('\n'),
                    },
                },
            ],
        };
    }
    throw new CaidoPromptError(`Unknown prompt "${name}"`);
}
//# sourceMappingURL=tool-schemas.js.map