import { chargeTarget, type OperationContext } from '@rangefoundry/use-cases'
import type { FastifyError, FastifyPluginAsync } from 'fastify'
import { computeErrorHandler } from '../compute/error-handler.ts'
import { describeAnswers } from './identity.ts'
import { noQuery } from './schemas.ts'

/**
 * The charge solver of the M3 model. Registered without
 * fastify-plugin, so its error handler applies to this route only; every answer carries the notice.
 */
export const chargeTargetRoutes: FastifyPluginAsync<OperationContext> = async (
  app,
  { catalogue, compute },
) => {
  app.setErrorHandler<FastifyError>(
    computeErrorHandler({ withNotice: () => true, truingDetails: false }),
  )
  describeAnswers(app, catalogue)

  const { body, response, example, summary, description, run } = chargeTarget
  app.post(
    '/interior/charge-target',
    {
      bodyLimit: 256 * 1024,
      schema: { querystring: noQuery },
      config: { body, errors: [404, 422, 503], response, example, summary, description },
    },
    async (request, reply) => {
      const { status, payload } = await run({ catalogue, compute }, request.body)
      return status === 200 ? payload : reply.code(status).send(payload)
    },
  )
}
