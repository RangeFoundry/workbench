import { STATUS_CODES } from 'node:http'
import { inlineRunner, type JsonSchema, jsonSchema } from '@rangefoundry/use-cases'
import type { Catalogue } from '@rangefoundry/use-cases/catalog'
import type { RouteOptions } from 'fastify'
import type { z } from 'zod'
import { buildApp } from './app.ts'
import type { OpenApiDocument, OpenApiOperation } from './openapi-document.ts'
import { API_SOURCE_URL, API_VERSION } from './version.ts'

declare module 'fastify' {
  interface FastifyContextConfig {
    /** zod schema of the JSON body, read by `buildOpenApi`. */
    body?: z.ZodType
    /** zod schema of the query string, read by `buildOpenApi`. */
    query?: z.ZodType
    /** zod schema of the 200 body, read by `buildOpenApi`; absent: any JSON object. */
    response?: z.ZodType
    /** The route's own (404, 422, 503), read by `buildOpenApi`, which adds those of Fastify (400, 413, 414, 415) and 500. */
    errors?: number[]
    /** One line on what the route answers. */
    summary?: string
    /** What the route reads or computes. */
    description?: string
    /** A valid request body. */
    example?: unknown
  }
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The path segments without the version: `/v1/bullets/{id}` gives `bullets` and `{id}`. */
const segments = (url: string) => url.split('/').filter((s) => s && !/^v\d+$/.test(s))

/** `get` and `/v1/bullets/{id}` give `getBulletsById`. */
const operationId = (method: string, url: string) =>
  method +
  segments(url)
    .map((s) =>
      s.startsWith('{') ? `By${capital(s.slice(1, -1))}` : s.split('-').map(capital).join(''),
    )
    .join('')

/** The groups of the reference, by the first path segment of a route. */
const tags = [
  {
    name: 'Records',
    description:
      'Cartridges with their C.I.P. sheet values, manufacturers, powders, primers, bullets and cases.',
    segments: ['cartridges', 'manufacturers', 'powders', 'primers', 'bullets', 'cases'],
  },
  {
    name: 'Competition',
    description:
      'Federations, disciplines, target faces and their mapping, caliber classes and event types with their scoring.',
    segments: [
      'federations',
      'disciplines',
      'target-faces',
      'target-mappings',
      'caliber-classes',
      'event-types',
    ],
  },
  {
    name: 'Exterior',
    description:
      'Trajectories, truing to observed drops or velocities, range strings and gyroscopic stability.',
    segments: ['exterior'],
  },
  {
    name: 'Interior',
    description:
      'Simulations of the shot inside the barrel and the charge that reaches a target. Results are simulations, not load data.',
    segments: ['interior'],
  },
]

const tagOf = (url: string) => {
  const first = segments(url)[0]
  const tag = tags.find((t) => t.segments.some((s) => s === first))
  if (!tag) throw new Error(`no tag for ${url}`)
  return tag.name
}

/** Fastify's (with `code`, for example `FST_ERR_VALIDATION`), the schema 400 (`issues`), the compute answers (`reason`, `missing`, `notice` and more; a typed refusal with its `code` and `params`), an unknown record id of any route with `code` `recordNotFound` and `params` `kind` and `id` and the 500 (`requestId`, the `reqId` of the server log line). */
const errorBody: JsonSchema = {
  type: 'object',
  properties: {
    statusCode: { type: 'integer' },
    error: { type: 'string' },
    message: { type: 'string' },
    code: { type: 'string' },
    params: {
      type: 'object',
      description:
        'A typed refusal or an unknown record id: the values its message needs, named by `code`. A number JSON cannot hold (`NaN`, `Infinity`) arrives as its text.',
    },
    detail: {
      type: 'object',
      description:
        'A truing answer: the refusal of the trajectory that stopped the fit, its `code` and `params`.',
    },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          path: { type: 'array', items: { type: ['string', 'integer'] } },
          message: { type: 'string' },
        },
        required: ['path', 'message'],
      },
    },
    reason: { type: 'string' },
    missing: {
      type: 'array',
      description:
        'The load file route with `reason` `missingValues`: every solver value the file lacks, with key, path in the file and stored quantity.',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          path: { type: 'array', items: { type: ['string', 'integer'] } },
          quantity: { type: 'string' },
        },
        required: ['key', 'path', 'quantity'],
      },
    },
    notice: { type: 'string' },
    requestId: { type: 'string' },
  },
  required: ['statusCode', 'error', 'message'],
}

/** 200; 400 when Fastify or zod validates the input (an undeclared query parameter included); its own `errors`; 413 (`bodyLimit`) and 415 (no JSON content type) with a body; 414 with a path parameter (the router's `maxParamLength`, 100 characters); 500. */
function responses(
  route: RouteOptions,
  url: string,
  inputs: (JsonSchema | undefined)[],
): OpenApiOperation['responses'] {
  const config = route.config ?? {}
  const statuses = [
    ...([...inputs, config.body].some(Boolean) ? [400] : []),
    ...(config.errors ?? []),
    ...(url.includes('{') ? [414] : []),
    ...(config.body ? [413, 415] : []),
    500,
  ].sort((a, b) => a - b)
  const json = (schema: JsonSchema) => ({ 'application/json': { schema } })
  return {
    200: {
      description: 'OK',
      content: json(config.response ? jsonSchema(config.response, 'output') : { type: 'object' }),
    },
    ...Object.fromEntries(
      statuses.map((s) => [
        s,
        {
          description:
            s === 400
              ? 'Bad Request: a query parameter or field the route does not declare, or a value its schema refuses; `message` or `issues` names it.'
              : s === 404
                ? 'Not Found: a record id the catalogue does not hold, with `code` `recordNotFound` and `params` `kind` and `id`.'
                : (STATUS_CODES[s] ?? String(s)),
          content: json({ $ref: '#/components/schemas/Error' }),
        },
      ]),
    ),
  }
}

function parameters(where: 'query' | 'path', schema: JsonSchema) {
  const required = (schema.required as string[] | undefined) ?? []
  const properties = (schema.properties ?? {}) as Record<string, JsonSchema>
  return Object.entries(properties).map(([name, { description, ...s }]) => ({
    name,
    in: where,
    required: where === 'path' || required.includes(name),
    ...(typeof description === 'string' && { description }),
    schema: s,
  }))
}

/** The operation of one method of a route, `url` in OpenAPI path form. */
function operationOf(route: RouteOptions, method: string, url: string): OpenApiOperation {
  const schema = (route.schema ?? {}) as { querystring?: JsonSchema; params?: JsonSchema }
  const query = route.config?.query ? jsonSchema(route.config.query) : schema.querystring
  const op: OpenApiOperation = {
    operationId: operationId(method.toLowerCase(), url),
    tags: [tagOf(url)],
    summary: route.config?.summary,
    description: route.config?.description,
    parameters: [...parameters('path', schema.params ?? {}), ...parameters('query', query ?? {})],
    responses: responses(route, url, [schema.params, query]),
  }
  if (route.config?.body)
    op.requestBody = {
      required: true,
      content: {
        'application/json': {
          schema: jsonSchema(route.config.body),
          ...(route.config.example !== undefined && { example: route.config.example }),
        },
      },
    }
  return op
}

/**
 * The contract document of the running routes: every route registered by `buildApp`, with its
 * query, path and body schemas (Fastify JSON schemas, or the zod schemas in the route `config`)
 * and responses: 200 with the `config.response` schema, else any JSON object, and each error
 * status with the shared `Error` body. `GET /` (the liveness probe) is not part of the contract.
 */
export async function buildOpenApi(): Promise<OpenApiDocument> {
  const routes: RouteOptions[] = []
  const app = buildApp({
    catalogue: {} as Catalogue,
    compute: inlineRunner,
    onRoute: (r) => routes.push(r),
  })
  await app.ready()
  await app.close()
  const paths: OpenApiDocument['paths'] = {}
  for (const route of routes) {
    if (route.url === '/') continue
    const url = route.url.replace(/:(\w+)/g, '{$1}')
    for (const method of [route.method].flat()) {
      if (method === 'HEAD') continue
      const op = operationOf(route, method, url)
      paths[url] = { ...paths[url], [method.toLowerCase()]: op }
    }
  }
  const sorted = Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b)))
  return {
    openapi: '3.1.0',
    info: {
      title: 'RangeFoundry API',
      version: API_VERSION,
      description: `Records of cartridges, components and competitions, and the exterior and interior ballistics models. Quantities are SI (m, kg, s, Pa, K, rad) unless a field names another unit. Results are simulations, not load data. [Source code of this version](${API_SOURCE_URL}) (AGPL-3.0-or-later).`,
    },
    tags: tags.map(({ name, description }) => ({ name, description })),
    paths: sorted,
    components: { schemas: { Error: errorBody } },
  }
}
