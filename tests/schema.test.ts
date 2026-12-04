import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Ajv2020Import from 'ajv/dist/2020.js'
import addFormatsImport from 'ajv-formats'
import { describe, expect, it } from 'vitest'
import { ALL_TOOL_DEFINITIONS, getEnabledToolDefinitions } from '../src/tools.js'

type AjvConstructor = typeof Ajv2020Import extends { default: infer D } ? D : typeof Ajv2020Import
type AddFormatsFn = typeof addFormatsImport extends { default: infer D } ? D : typeof addFormatsImport

const Ajv2020 = (
  typeof (Ajv2020Import as { default?: unknown }).default === 'function'
    ? (Ajv2020Import as unknown as { default: AjvConstructor }).default
    : Ajv2020Import
) as unknown as new (opts?: Record<string, unknown>) => {
  validateSchema: (schema: unknown) => boolean
  compile: (schema: unknown) => (data: unknown) => boolean
  errorsText: (errors?: unknown) => string
  errors?: unknown
}

const addFormats = (
  typeof (addFormatsImport as { default?: unknown }).default === 'function'
    ? (addFormatsImport as unknown as { default: AddFormatsFn }).default
    : addFormatsImport
) as unknown as (ajv: unknown) => void

function createValidator() {
  const ajv = new Ajv2020({ strict: true, allErrors: true })
  addFormats(ajv)
  return ajv
}

function assertNoBooleanRequiredInTree(node: unknown, path = 'root'): void {
  if (typeof node !== 'object' || node === null) return
  const record = node as Record<string, unknown>

  if ('required' in record) {
    expect(
      Array.isArray(record.required),
      `${path}.required must be an array of property names (Anthropic rejects boolean required on properties)`,
    ).toBe(true)
    const reqList = record.required as unknown[]
    const props = (record.properties ?? {}) as Record<string, unknown>
    for (const key of reqList) {
      expect(typeof key, `${path}.required entries must be strings`).toBe('string')
      expect(
        typeof key === 'string' && key in props,
        `${path}.required key "${String(key)}" must exist in ${path}.properties`,
      ).toBe(true)
    }
    expect(new Set(reqList).size, `${path}.required must not contain duplicate keys`).toBe(reqList.length)
  }

  for (const [k, value] of Object.entries(record)) {
    if (Array.isArray(value)) {
      value.forEach((item, idx) => assertNoBooleanRequiredInTree(item, `${path}.${k}[${idx}]`))
    } else if (typeof value === 'object' && value !== null) {
      assertNoBooleanRequiredInTree(value, `${path}.${k}`)
    }
  }
}

describe('Caido MCP Tool JSON Schema 2020-12 & Anthropic API compatibility', () => {
  const ajv = createValidator()

  it('exposes 10 tools normally and 7 read-only tools when CAIDO_READ_ONLY=1', () => {
    expect(ALL_TOOL_DEFINITIONS.map((d) => d.tool.name)).toEqual([
      'get_instance_status',
      'list_projects',
      'select_project',
      'list_scopes',
      'create_scope',
      'list_filter_presets',
      'list_requests',
      'get_request',
      'list_findings',
      'create_finding',
    ])

    expect(getEnabledToolDefinitions(true).map((d) => d.tool.name)).toEqual([
      'get_instance_status',
      'list_projects',
      'list_scopes',
      'list_filter_presets',
      'list_requests',
      'get_request',
      'list_findings',
    ])
  })

  for (const { tool } of ALL_TOOL_DEFINITIONS) {
    it(`validates "${tool.name}" inputSchema against JSON Schema 2020-12 and Anthropic tool rules`, () => {
      expect(tool.name).toMatch(/^[a-z0-9_-]{1,64}$/)
      expect(Boolean(tool.description && tool.description.length > 20)).toBe(true)

      const schema = tool.inputSchema as Record<string, unknown>
      expect(schema.type).toBe('object')
      expect(schema.additionalProperties).toBe(false)
      expect(schema.oneOf).toBeUndefined()
      expect(schema.anyOf).toBeUndefined()
      expect(schema.allOf).toBeUndefined()
      expect(schema.not).toBeUndefined()

      assertNoBooleanRequiredInTree(schema, tool.name)

      const validMeta = ajv.validateSchema(schema)
      expect(validMeta, `JSON Schema 2020-12 errors for ${tool.name}: ${ajv.errorsText(ajv.errors)}`).toBe(true)

      const validate = ajv.compile(schema)
      expect(typeof validate).toBe('function')
      expect(validate({ unexpectedField: true })).toBe(false)
    })
  }

  it('validates positive and negative sample payloads with compiled JSON Schema 2020-12 validators', () => {
    const byName = new Map(ALL_TOOL_DEFINITIONS.map((d) => [d.tool.name, ajv.compile(d.tool.inputSchema)]))

    expect(byName.get('get_instance_status')!({})).toBe(true)
    expect(byName.get('select_project')!({ projectId: 'proj_01', confirm: true })).toBe(true)
    expect(byName.get('select_project')!({})).toBe(false)

    expect(
      byName.get('create_scope')!({
        name: 'Staging API',
        allowlist: ['*.staging.example.com'],
        denylist: ['internal.staging.example.com'],
        confirm: false,
      }),
    ).toBe(true)
    expect(byName.get('create_scope')!({ name: 'Empty Allowlist', allowlist: [] })).toBe(false)

    expect(
      byName.get('list_requests')!({
        filter: 'req.method.eq:"POST" AND resp.code.gte:400',
        first: 25,
        orderBy: 'RESP_STATUS_CODE',
        ordering: 'DESC',
      }),
    ).toBe(true)
    expect(byName.get('list_requests')!({ first: 0 })).toBe(false)
    expect(byName.get('list_requests')!({ orderBy: 'INVALID_FIELD' })).toBe(false)

    expect(byName.get('get_request')!({ requestId: '1042', includeRequestRaw: true })).toBe(true)
    expect(byName.get('get_request')!({ requestId: '' })).toBe(false)

    expect(byName.get('list_findings')!({ reporter: 'caido-mcp', first: 10, orderBy: 'CREATED_AT' })).toBe(true)
    expect(
      byName.get('create_finding')!({
        requestId: '1042',
        title: 'Missing HSTS header on login response',
        reporter: 'caido-mcp',
        confirm: true,
      }),
    ).toBe(true)
    expect(byName.get('create_finding')!({ requestId: '1042' })).toBe(false)
  })

  it('keeps package.json mcpName and server.json aligned for the Official MCP Registry', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as {
      name: string
      version: string
      mcpName: string
    }
    const manifest = JSON.parse(readFileSync(resolve(process.cwd(), 'server.json'), 'utf8')) as {
      $schema: string
      name: string
      description: string
      version: string
      icons?: Array<{ src: string; mimeType?: string; sizes?: string[] }>
      packages: Array<{
        registryType: string
        identifier: string
        fileSha256?: string
        transport: { type: string }
      }>
    }
    const mcpbManifest = JSON.parse(readFileSync(resolve(process.cwd(), 'manifest.json'), 'utf8')) as {
      manifest_version: string
      version: string
      icon: string
      tools: Array<{ name: string; description: string }>
      prompts: Array<{ name: string; description: string; arguments: string[]; text: string }>
      compatibility: { platforms: string[]; runtimes: { node: string } }
      user_config: Record<string, { required?: boolean; sensitive?: boolean }>
    }
    const iconBuf = readFileSync(resolve(process.cwd(), 'icon.png'))

    expect(pkg.version).toBe('0.1.2')
    expect(pkg.mcpName).toBe('io.github.khoap1220-hue/caido-mcp')
    expect(manifest.name).toBe(pkg.mcpName)
    expect(manifest.version).toBe(pkg.version)
    expect(manifest.$schema).toContain('static.modelcontextprotocol.io/schemas/')
    expect(manifest.description.length).toBeLessThanOrEqual(100)
    expect(manifest.icons).toEqual([
      {
        src: 'https://raw.githubusercontent.com/khoap1220-hue/caido-mcp/main/icon.png',
        mimeType: 'image/png',
        sizes: ['256x256'],
      },
    ])
    expect(manifest.packages[0]?.registryType).toBe('mcpb')
    expect(manifest.packages[0]?.identifier).toBe(
      `https://github.com/khoap1220-hue/caido-mcp/releases/download/v${pkg.version}/caido-mcp.mcpb`,
    )
    expect(manifest.packages[0]?.fileSha256).toMatch(/^[0-9a-f]{64}$/)
    expect(manifest.packages[0]?.transport.type).toBe('stdio')

    expect(mcpbManifest.manifest_version).toBe('0.3')
    expect(mcpbManifest.version).toBe(pkg.version)
    expect(mcpbManifest.icon).toBe('icon.png')
    expect(mcpbManifest.tools).toEqual(
      ALL_TOOL_DEFINITIONS.map((d) => ({
        name: d.tool.name,
        description: d.tool.description ?? '',
      })),
    )
    expect(mcpbManifest.prompts.map((p) => p.name)).toEqual([
      'triage-high-severity-findings',
      'hunt-auth-bypass-httpql',
    ])
    expect(mcpbManifest.compatibility).toEqual({
      platforms: ['darwin', 'win32', 'linux'],
      runtimes: { node: '>=18.0.0' },
    })
    expect(mcpbManifest.user_config.caido_pat?.sensitive).toBe(true)
    expect(mcpbManifest.user_config.caido_pat?.required).toBe(false)

    expect(iconBuf.byteLength).toBeGreaterThan(2048)
    expect(iconBuf.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    expect(iconBuf.readUInt32BE(16)).toBe(256)
    expect(iconBuf.readUInt32BE(20)).toBe(256)
    expect(iconBuf[24]).toBe(8)
    expect(iconBuf[25]).toBe(6)
  })
})
