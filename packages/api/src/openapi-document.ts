/** The OpenAPI document type that `openapi.ts` builds and `app.ts` serves. */

import type { JsonSchema } from '@rangefoundry/use-cases'

/** The parts of an OpenAPI 3.1 document that the breaking-change check and the reference read. */
export interface OpenApiDocument {
  openapi: '3.1.0'
  info: { title: string; version: string; description: string }
  tags: { name: string; description: string }[]
  paths: Record<string, Record<string, OpenApiOperation>>
  components: { schemas: Record<string, JsonSchema> }
}

/** One operation: parameters, a JSON request body and the JSON responses by status. */
export interface OpenApiOperation {
  /** `<method><path words>`, for example `getBulletsById`; unique per operation. */
  operationId?: string | undefined
  /** The group of the route in the reference, one of `tags`. */
  tags?: string[] | undefined
  /** One line on what the route answers. */
  summary?: string | undefined
  /** What the route reads or computes. */
  description?: string | undefined
  parameters?: {
    name: string
    in: 'query' | 'path'
    required: boolean
    description?: string
    schema: JsonSchema
  }[]
  requestBody?: {
    required: true
    content: { 'application/json': { schema: JsonSchema; example?: unknown } }
  }
  responses: Record<
    string,
    {
      description: string
      headers?: Record<string, { schema: JsonSchema }>
      content?: { 'application/json': { schema: JsonSchema } }
    }
  >
}
