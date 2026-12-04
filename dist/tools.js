import { z } from 'zod';
import { CaidoApiError } from './client.js';
const REQUEST_ORDER_ENUM = [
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
const FINDING_ORDER_ENUM = ['CREATED_AT', 'HOST', 'ID', 'PATH', 'REPORTER', 'TITLE'];
const ORDERING_ENUM = ['ASC', 'DESC'];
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
const selectProjectArgsSchema = z
    .object({
    projectId: z.string().min(1),
    confirm: z.boolean().optional(),
})
    .strict();
const createScopeArgsSchema = z
    .object({
    name: z.string().min(1).max(128),
    allowlist: z.array(z.string().min(1)).min(1),
    denylist: z.array(z.string().min(1)).optional(),
    confirm: z.boolean().optional(),
})
    .strict();
const listRequestsArgsSchema = z
    .object({
    filter: z.string().min(1).optional(),
    scopeId: z.string().min(1).optional(),
    first: z.number().int().min(1).max(100).optional(),
    after: z.string().min(1).optional(),
    orderBy: z.enum(REQUEST_ORDER_ENUM).optional(),
    ordering: z.enum(ORDERING_ENUM).optional(),
    includeRequestRaw: z.boolean().optional(),
    includeResponseRaw: z.boolean().optional(),
})
    .strict();
const getRequestArgsSchema = z
    .object({
    requestId: z.string().min(1),
    includeRequestRaw: z.boolean().optional(),
    includeResponseRaw: z.boolean().optional(),
})
    .strict();
const listFindingsArgsSchema = z
    .object({
    reporter: z.string().min(1).optional(),
    first: z.number().int().min(1).max(100).optional(),
    after: z.string().min(1).optional(),
    orderBy: z.enum(FINDING_ORDER_ENUM).optional(),
    ordering: z.enum(ORDERING_ENUM).optional(),
})
    .strict();
const createFindingArgsSchema = z
    .object({
    requestId: z.string().min(1),
    title: z.string().min(1).max(256),
    reporter: z.string().min(1).max(128).optional(),
    description: z.string().max(16_384).optional(),
    dedupeKey: z.string().min(1).max(256).optional(),
    confirm: z.boolean().optional(),
})
    .strict();
const emptyArgsSchema = z.object({}).strict();
function okResult(summary, structuredContent) {
    return {
        content: [{ type: 'text', text: `${summary}\n\n${JSON.stringify(structuredContent, null, 2)}` }],
        structuredContent,
    };
}
function errorResult(message) {
    return {
        isError: true,
        content: [{ type: 'text', text: message }],
    };
}
export async function dispatchToolCall(client, readOnly, toolName, rawArgs) {
    const args = rawArgs ?? {};
    const definition = ALL_TOOL_DEFINITIONS.find((entry) => entry.tool.name === toolName);
    if (!definition) {
        return errorResult(`Unknown tool "${toolName}"`);
    }
    if (readOnly && definition.writeOperation) {
        return errorResult(`Tool "${toolName}" is disabled because CAIDO_READ_ONLY is enabled. Unset CAIDO_READ_ONLY or set CAIDO_READ_ONLY=0 to permit write operations.`);
    }
    try {
        client.assertConfigured();
        switch (toolName) {
            case 'get_instance_status': {
                emptyArgsSchema.parse(args);
                const [health, viewer, projects] = await Promise.all([
                    client.getHealth(),
                    client.getViewer(),
                    client.listProjects(),
                ]);
                const payload = {
                    health,
                    viewer,
                    projectCount: projects.length,
                    projects: projects.map((p) => ({
                        id: p.id,
                        name: p.name,
                        status: p.status,
                        readOnly: p.readOnly,
                    })),
                };
                return okResult(`Caido ${health.version} (${health.ready ? 'ready' : 'not ready'}) — ${projects.length} project(s), viewer=${viewer.name ?? viewer.email ?? viewer.typename}`, payload);
            }
            case 'list_projects': {
                emptyArgsSchema.parse(args);
                const projects = await client.listProjects();
                return okResult(`Retrieved ${projects.length} Caido project(s).`, {
                    count: projects.length,
                    projects,
                });
            }
            case 'select_project': {
                const parsed = selectProjectArgsSchema.parse(args);
                const projects = await client.listProjects();
                const target = projects.find((p) => p.id === parsed.projectId);
                if (!target) {
                    return errorResult(`Project ID "${parsed.projectId}" was not found among ${projects.length} available project(s). Call list_projects first.`);
                }
                if (!parsed.confirm) {
                    return okResult(`Dry-run preview: ready to switch active Caido project to "${target.name}" (${target.id}). Re-run with confirm=true to apply.`, {
                        dryRun: true,
                        applied: false,
                        targetProject: target,
                    });
                }
                const selected = await client.selectProject(parsed.projectId);
                return okResult(`Selected active Caido project "${selected.name}" (${selected.id}).`, {
                    dryRun: false,
                    applied: true,
                    project: selected,
                });
            }
            case 'list_scopes': {
                emptyArgsSchema.parse(args);
                const scopes = await client.listScopes();
                return okResult(`Retrieved ${scopes.length} target scope(s).`, {
                    count: scopes.length,
                    scopes,
                });
            }
            case 'create_scope': {
                const parsed = createScopeArgsSchema.parse(args);
                const denylist = parsed.denylist ?? [];
                if (!parsed.confirm) {
                    return okResult(`Dry-run preview: ready to create scope "${parsed.name}" with ${parsed.allowlist.length} allowlist rule(s) and ${denylist.length} denylist rule(s). Re-run with confirm=true to apply.`, {
                        dryRun: true,
                        applied: false,
                        proposedScope: {
                            name: parsed.name,
                            allowlist: parsed.allowlist,
                            denylist,
                        },
                    });
                }
                const created = await client.createScope({
                    name: parsed.name,
                    allowlist: parsed.allowlist,
                    denylist,
                });
                return okResult(`Created Caido scope "${created.name}" (${created.id}).`, {
                    dryRun: false,
                    applied: true,
                    scope: created,
                });
            }
            case 'list_filter_presets': {
                emptyArgsSchema.parse(args);
                const presets = await client.listFilterPresets();
                return okResult(`Retrieved ${presets.length} filter preset(s).`, {
                    count: presets.length,
                    presets,
                });
            }
            case 'list_requests': {
                const parsed = listRequestsArgsSchema.parse(args);
                const connection = await client.listRequests({
                    first: parsed.first,
                    after: parsed.after,
                    filter: parsed.filter,
                    scopeId: parsed.scopeId,
                    orderBy: parsed.orderBy,
                    ordering: parsed.ordering,
                    includeRequestRaw: parsed.includeRequestRaw,
                    includeResponseRaw: parsed.includeResponseRaw,
                });
                return okResult(`Returned ${connection.items.length} HTTP request(s)${parsed.filter ? ` matching HTTPQL \`${parsed.filter}\`` : ''}.`, {
                    count: connection.items.length,
                    filter: parsed.filter ?? null,
                    scopeId: parsed.scopeId ?? null,
                    pageInfo: connection.pageInfo,
                    items: connection.items,
                });
            }
            case 'get_request': {
                const parsed = getRequestArgsSchema.parse(args);
                const record = await client.getRequest(parsed.requestId, {
                    includeRequestRaw: parsed.includeRequestRaw ?? true,
                    includeResponseRaw: parsed.includeResponseRaw ?? true,
                });
                if (!record) {
                    return errorResult(`Caido request "${parsed.requestId}" was not found in the active project.`);
                }
                return okResult(`Fetched HTTP ${record.method} ${record.isTls ? 'https' : 'http'}://${record.host}:${record.port}${record.path} (status=${record.response?.statusCode ?? 'pending'}).`, {
                    request: record,
                });
            }
            case 'list_findings': {
                const parsed = listFindingsArgsSchema.parse(args);
                const connection = await client.listFindings({
                    first: parsed.first,
                    after: parsed.after,
                    reporter: parsed.reporter,
                    orderBy: parsed.orderBy,
                    ordering: parsed.ordering,
                });
                return okResult(`Returned ${connection.items.length} security finding(s).`, {
                    count: connection.items.length,
                    reporter: parsed.reporter ?? null,
                    pageInfo: connection.pageInfo,
                    items: connection.items,
                });
            }
            case 'create_finding': {
                const parsed = createFindingArgsSchema.parse(args);
                const reporter = parsed.reporter ?? 'caido-mcp';
                const targetReq = await client.getRequest(parsed.requestId, {
                    includeRequestRaw: false,
                    includeResponseRaw: false,
                });
                if (!targetReq) {
                    return errorResult(`Cannot attach finding: request ID "${parsed.requestId}" does not exist in the active Caido project.`);
                }
                if (!parsed.confirm) {
                    return okResult(`Dry-run preview: ready to create finding "${parsed.title}" on ${targetReq.method} ${targetReq.host}${targetReq.path} (requestId=${parsed.requestId}). Re-run with confirm=true to apply.`, {
                        dryRun: true,
                        applied: false,
                        targetRequest: {
                            id: targetReq.id,
                            method: targetReq.method,
                            host: targetReq.host,
                            path: targetReq.path,
                        },
                        proposedFinding: {
                            requestId: parsed.requestId,
                            title: parsed.title,
                            reporter,
                            description: parsed.description ?? null,
                            dedupeKey: parsed.dedupeKey ?? null,
                        },
                    });
                }
                const finding = await client.createFinding({
                    requestId: parsed.requestId,
                    title: parsed.title,
                    reporter,
                    description: parsed.description,
                    dedupeKey: parsed.dedupeKey,
                });
                return okResult(`Created Caido finding "${finding.title}" (${finding.id}).`, {
                    dryRun: false,
                    applied: true,
                    finding,
                });
            }
            default:
                return errorResult(`Unhandled tool "${toolName}"`);
        }
    }
    catch (error) {
        if (error instanceof z.ZodError) {
            const issues = error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
            return errorResult(`Invalid arguments for "${toolName}": ${issues}`);
        }
        if (error instanceof CaidoApiError) {
            return errorResult(error.message);
        }
        const detail = error instanceof Error ? error.message : String(error);
        return errorResult(`Unexpected error in "${toolName}": ${detail}`);
    }
}
//# sourceMappingURL=tools.js.map