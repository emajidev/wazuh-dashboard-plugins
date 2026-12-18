/*
 * Routes for the AI Agents harness configuration.
 * Reads and writes run as the current user, so the indexer security plugin
 * decides who may view or change the configuration.
 */
import { IRouter } from 'opensearch_dashboards/server';
import { schema } from '@osd/config-schema';
import {
  AI_AGENTS_API_KEY_ENV,
  AI_AGENTS_APPROVAL_MODE,
  AI_AGENTS_HARNESS_DOC_ID,
  AI_AGENTS_INDEX,
  AI_AGENTS_MODELS,
  DEFAULT_HARNESS_CONFIG,
} from '../../common/ai-agents';

const ANTHROPIC_API = 'https://api.anthropic.com/v1';

const harnessSchema = schema.object({
  enabled: schema.boolean(),
  provider: schema.literal('anthropic'),
  model: schema.oneOf(
    AI_AGENTS_MODELS.map(({ value }) => schema.literal(value)) as any,
  ),
  approvalMode: schema.literal(AI_AGENTS_APPROVAL_MODE),
  maxTokens: schema.number({ min: 256, max: 8192 }),
  temperature: schema.number({ min: 0, max: 1 }),
  timeoutSeconds: schema.number({ min: 5, max: 120 }),
  maxRequestsPerHour: schema.number({ min: 1, max: 1000 }),
  redactSensitiveData: schema.boolean(),
  systemPrompt: schema.string({ maxLength: 8000 }),
});

const apiKeyConfigured = () => Boolean(process.env[AI_AGENTS_API_KEY_ENV]);

const errorResponse = (response, error, fallback: string) => {
  const statusCode = error?.meta?.statusCode || error?.statusCode || 500;
  return response.customError({
    statusCode: statusCode >= 400 && statusCode < 600 ? statusCode : 500,
    body: { message: error?.message || fallback },
  });
};

export function AiAgentsRoutes(router: IRouter) {
  router.get(
    { path: '/ai-agents/harness', validate: false },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        let config = DEFAULT_HARNESS_CONFIG;
        let saved = false;
        try {
          const { body } = await client.get({
            index: AI_AGENTS_INDEX,
            id: AI_AGENTS_HARNESS_DOC_ID,
          });
          config = { ...DEFAULT_HARNESS_CONFIG, ...body._source };
          saved = true;
        } catch (error) {
          if (error?.meta?.statusCode !== 404) throw error;
        }
        return response.ok({
          body: { config, saved, apiKeyConfigured: apiKeyConfigured() },
        });
      } catch (error) {
        return errorResponse(response, error, 'Could not read the harness.');
      }
    },
  );

  router.put(
    { path: '/ai-agents/harness', validate: { body: harnessSchema } },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        const config = {
          ...request.body,
          updatedAt: new Date().toISOString(),
        };
        await client.index({
          index: AI_AGENTS_INDEX,
          id: AI_AGENTS_HARNESS_DOC_ID,
          body: config,
          refresh: 'wait_for',
        });
        return response.ok({
          body: { config, saved: true, apiKeyConfigured: apiKeyConfigured() },
        });
      } catch (error) {
        return errorResponse(response, error, 'Could not save the harness.');
      }
    },
  );

  // Checks that the API key is valid and the model exists. No alert data is sent.
  router.post(
    {
      path: '/ai-agents/harness/test',
      validate: {
        body: schema.object({
          model: schema.oneOf(
            AI_AGENTS_MODELS.map(({ value }) => schema.literal(value)) as any,
          ),
        }),
      },
    },
    async (context, request, response) => {
      const apiKey = process.env[AI_AGENTS_API_KEY_ENV];
      if (!apiKey) {
        return response.ok({
          body: {
            ok: false,
            message: `The ${AI_AGENTS_API_KEY_ENV} variable is not set in the dashboard.`,
          },
        });
      }
      try {
        const result = await fetch(
          `${ANTHROPIC_API}/models/${encodeURIComponent(request.body.model)}`,
          {
            headers: {
              'x-api-key': apiKey,
              'anthropic-version': '2023-06-01',
            },
            signal: AbortSignal.timeout(15000),
          },
        );
        return response.ok({
          body: {
            ok: result.ok,
            status: result.status,
            message: result.ok
              ? 'Connection to Anthropic succeeded and the model is available.'
              : `Anthropic answered HTTP ${result.status}.`,
          },
        });
      } catch (error) {
        return response.ok({
          body: {
            ok: false,
            message: `Could not reach Anthropic: ${error?.message || error}`,
          },
        });
      }
    },
  );
}
