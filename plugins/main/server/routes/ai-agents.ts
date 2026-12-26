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
  AI_AGENTS_COMPONENTS_DOC_ID,
  AI_AGENTS_FLOW_DOC_ID,
  AI_AGENTS_HARNESS_DOC_ID,
  AI_AGENTS_INDEX,
  AI_AGENTS_MODELS,
  COMPONENT_ID_PATTERN,
  COMPONENT_TYPE_ORDER,
  DEFAULT_COMPONENTS,
  DEFAULT_FLOW,
  DEFAULT_HARNESS_CONFIG,
  MAX_COMPONENTS,
  MAX_FLOW_EDGES,
  MAX_FLOW_NODES,
  MAX_OUTPUT_TOKENS,
  USAGE_PERIODS,
  DecisionRecord,
  UsageRecord,
  UsageSummary,
} from '../../common/ai-agents';

const ACTION_ID_PATTERN = /^action-[a-f0-9]{40}$/;
const ANTHROPIC_API = 'https://api.anthropic.com/v1';

const harnessSchema = schema.object({
  enabled: schema.boolean(),
  provider: schema.literal('anthropic'),
  model: schema.oneOf(
    AI_AGENTS_MODELS.map(({ value }) => schema.literal(value)) as any,
  ),
  approvalMode: schema.literal(AI_AGENTS_APPROVAL_MODE),
  maxTokens: schema.number({
    min: MAX_OUTPUT_TOKENS.min,
    max: MAX_OUTPUT_TOKENS.max,
  }),
  maxTokensPerDay: schema.number({ min: 1000, max: 100000000 }),
  maxCostPerDayUsd: schema.number({ min: 0.01, max: 100000 }),
  temperature: schema.number({ min: 0, max: 1 }),
  timeoutSeconds: schema.number({ min: 5, max: 120 }),
  maxRequestsPerHour: schema.number({ min: 1, max: 1000 }),
  redactSensitiveData: schema.boolean(),
  systemPrompt: schema.string({ maxLength: 8000 }),
});

const modelValues = AI_AGENTS_MODELS.map(({ value }) => value);
const nullable = (type: any) => schema.oneOf([type, schema.literal(null)]);

const componentSchema = schema.object({
  id: schema.string({
    validate: value =>
      COMPONENT_ID_PATTERN.test(value) ? undefined : 'invalid component id',
  }),
  name: schema.string({ minLength: 2, maxLength: 50 }),
  type: schema.oneOf(
    COMPONENT_TYPE_ORDER.map(type => schema.literal(type)) as any,
  ),
  description: schema.string({ maxLength: 300 }),
  enabled: schema.boolean(),
  deterministic: schema.boolean(),
  engine: schema.string({ maxLength: 60 }),
  rules: schema.arrayOf(schema.string({ maxLength: 300 }), { maxSize: 30 }),
  provider: schema.literal('anthropic'),
  model: nullable(
    schema.oneOf(modelValues.map(value => schema.literal(value)) as any),
  ),
  temperature: nullable(schema.number({ min: 0, max: 1 })),
  maxTokens: nullable(
    schema.number({
      min: MAX_OUTPUT_TOKENS.min,
      max: MAX_OUTPUT_TOKENS.max,
    }),
  ),
});

const flowSchema = schema.object({
  nodes: schema.arrayOf(
    schema.object({
      id: schema.string({ maxLength: 100 }),
      componentId: schema.string({ maxLength: 64 }),
      x: schema.number({ min: -100000, max: 100000 }),
      y: schema.number({ min: -100000, max: 100000 }),
    }),
    { maxSize: MAX_FLOW_NODES },
  ),
  edges: schema.arrayOf(
    schema.object({
      id: schema.string({ maxLength: 220 }),
      from: schema.string({ maxLength: 100 }),
      to: schema.string({ maxLength: 100 }),
    }),
    { maxSize: MAX_FLOW_EDGES },
  ),
});

const componentIdParam = schema.object({
  id: schema.string({
    validate: value =>
      COMPONENT_ID_PATTERN.test(value) ? undefined : 'invalid component id',
  }),
});

/** Returns the reason a set of components is not acceptable, or undefined. */
const invalidComponents = (components: any[]): string | undefined => {
  if (components.length > MAX_COMPONENTS) {
    return `Up to ${MAX_COMPONENTS} components are allowed.`;
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const component of components) {
    if (ids.has(component.id))
      return `Duplicated component id ${component.id}.`;
    ids.add(component.id);
    const name = component.name.trim().toLowerCase();
    if (names.has(name)) return `Duplicated component name ${component.name}.`;
    names.add(name);
    if (component.deterministic && component.model !== null) {
      return `${component.name} is deterministic and cannot use a model.`;
    }
  }
  return undefined;
};

/** Returns the reason a flow is not acceptable, or undefined. */
const invalidFlow = (flow: any, componentIds: Set<string>) => {
  const nodeIds = new Set<string>();
  const usedComponents = new Set<string>();
  for (const node of flow.nodes) {
    if (nodeIds.has(node.id)) return `Duplicated node ${node.id}.`;
    nodeIds.add(node.id);
    if (!componentIds.has(node.componentId)) {
      return `Unknown component ${node.componentId}.`;
    }
    if (usedComponents.has(node.componentId)) {
      return `Component ${node.componentId} appears twice in the flow.`;
    }
    usedComponents.add(node.componentId);
  }
  const pairs = new Set<string>();
  for (const edge of flow.edges) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      return 'A connection points to a node that is not in the flow.';
    }
    if (edge.from === edge.to) return 'A node cannot connect to itself.';
    const pair = `${edge.from}>${edge.to}`;
    if (pairs.has(pair)) return 'Duplicated connection.';
    pairs.add(pair);
  }
  return undefined;
};

const readDoc = async (client, id: string) => {
  try {
    const { body } = await client.get({ index: AI_AGENTS_INDEX, id });
    return body._source;
  } catch (error) {
    if (error?.meta?.statusCode === 404) return null;
    throw error;
  }
};

const saveDoc = (client, id: string, body: object) =>
  client.index({
    index: AI_AGENTS_INDEX,
    id,
    body: { ...body, updatedAt: new Date().toISOString() },
    refresh: 'wait_for',
  });

/** Records written by the agent runtime for a component. [] if there are none. */
const readRecords = async (
  client,
  kind: 'usage' | 'decision',
  componentId: string,
  filters: object[],
  size: number,
): Promise<any[]> => {
  try {
    const { body } = await client.search({
      index: AI_AGENTS_INDEX,
      body: {
        size,
        sort: [{ timestamp: { order: 'desc', unmapped_type: 'date' } }],
        query: {
          bool: {
            filter: [
              { term: { 'kind.keyword': kind } },
              { term: { 'componentId.keyword': componentId } },
              ...filters,
            ],
          },
        },
      },
    });
    return body.hits.hits.map(hit => hit._source);
  } catch (error) {
    // The index does not exist until something is saved or recorded.
    if (error?.meta?.statusCode === 404) return [];
    throw error;
  }
};

const periodFilter = (period: string): object[] => {
  const hours = USAGE_PERIODS.find(item => item.value === period)?.hours || 0;
  return hours ? [{ range: { timestamp: { gte: `now-${hours}h` } } }] : [];
};

const average = (values: (number | null)[]): number | null => {
  const present = values.filter((value): value is number => value !== null);
  return present.length
    ? present.reduce((sum, value) => sum + value, 0) / present.length
    : null;
};

const summarizeUsage = (records: UsageRecord[]): UsageSummary => ({
  runs: records.map(({ runId, timestamp }) => ({ runId, timestamp })),
  records: records.length,
  cpuPercent: average(records.map(record => record.cpuPercent ?? null)),
  ramMb: average(records.map(record => record.ramMb ?? null)),
  peakRamMb: records.reduce<number | null>(
    (peak, record) =>
      record.ramMb == null ? peak : Math.max(peak ?? 0, record.ramMb),
    null,
  ),
  inputTokens: records.reduce((sum, r) => sum + (r.inputTokens || 0), 0),
  outputTokens: records.reduce((sum, r) => sum + (r.outputTokens || 0), 0),
  costUsd: records.reduce((sum, r) => sum + (r.costUsd || 0), 0),
  executionMs: records.reduce((sum, r) => sum + (r.executionMs || 0), 0),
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

  // Components and flow of the agents workspace. Defaults are returned until
  // the first save, and `saved` tells the client which ones are stored.
  router.get(
    { path: '/ai-agents/workspace', validate: false },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        const [components, flow] = await Promise.all([
          readDoc(client, AI_AGENTS_COMPONENTS_DOC_ID),
          readDoc(client, AI_AGENTS_FLOW_DOC_ID),
        ]);
        return response.ok({
          body: {
            components: components?.components ?? DEFAULT_COMPONENTS,
            flow: flow
              ? { nodes: flow.nodes, edges: flow.edges }
              : DEFAULT_FLOW,
            saved: { components: Boolean(components), flow: Boolean(flow) },
          },
        });
      } catch (error) {
        return errorResponse(response, error, 'Could not read the agents.');
      }
    },
  );

  router.put(
    {
      path: '/ai-agents/workspace/components',
      validate: {
        body: schema.object({
          components: schema.arrayOf(componentSchema, {
            maxSize: MAX_COMPONENTS,
          }),
        }),
      },
    },
    async (context, request, response) => {
      const problem = invalidComponents(request.body.components);
      if (problem) return response.badRequest({ body: { message: problem } });
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        await saveDoc(client, AI_AGENTS_COMPONENTS_DOC_ID, {
          components: request.body.components,
        });
        return response.ok({ body: { components: request.body.components } });
      } catch (error) {
        return errorResponse(response, error, 'Could not save the agents.');
      }
    },
  );

  router.put(
    {
      path: '/ai-agents/workspace/flow',
      validate: { body: schema.object({ flow: flowSchema }) },
    },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        const stored = await readDoc(client, AI_AGENTS_COMPONENTS_DOC_ID);
        const components = stored?.components ?? DEFAULT_COMPONENTS;
        const problem = invalidFlow(
          request.body.flow,
          new Set(components.map(component => component.id)),
        );
        if (problem) return response.badRequest({ body: { message: problem } });
        await saveDoc(client, AI_AGENTS_FLOW_DOC_ID, request.body.flow);
        return response.ok({ body: { flow: request.body.flow } });
      } catch (error) {
        return errorResponse(response, error, 'Could not save the flow.');
      }
    },
  );

  // Metrics recorded by the runtime for one component. Empty until it runs.
  router.get(
    {
      path: '/ai-agents/components/{id}/usage',
      validate: {
        params: componentIdParam,
        query: schema.object({
          period: schema.string({
            defaultValue: 'all',
            validate: value =>
              USAGE_PERIODS.some(item => item.value === value)
                ? undefined
                : 'invalid period',
          }),
          runId: schema.maybe(schema.string({ maxLength: 100 })),
        }),
      },
    },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        const filters: object[] = periodFilter(request.query.period);
        if (request.query.runId) {
          filters.push({ term: { 'runId.keyword': request.query.runId } });
        }
        const records = (await readRecords(
          client,
          'usage',
          request.params.id,
          filters,
          500,
        )) as UsageRecord[];
        return response.ok({
          body: {
            available: records.length > 0,
            usage: summarizeUsage(records),
          },
        });
      } catch (error) {
        return errorResponse(response, error, 'Could not read the usage.');
      }
    },
  );

  // Decision summaries recorded by the runtime. Reasoning chains are not stored.
  router.get(
    {
      path: '/ai-agents/components/{id}/decisions',
      validate: {
        params: componentIdParam,
        query: schema.object({
          limit: schema.number({ min: 1, max: 200, defaultValue: 50 }),
        }),
      },
    },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        const items = (await readRecords(
          client,
          'decision',
          request.params.id,
          [],
          request.query.limit,
        )) as DecisionRecord[];
        return response.ok({
          body: {
            items: items.map(item => ({
              timestamp: item.timestamp,
              runId: item.runId,
              action: item.action,
              summary: item.summary,
              reason: item.reason,
              status: item.status,
              latencyMs: item.latencyMs,
              tools: item.tools || [],
            })),
          },
        });
      } catch (error) {
        return errorResponse(response, error, 'Could not read the decisions.');
      }
    },
  );

  // Remediations proposed by the agents. Nothing is executed: a person approves
  // or rejects each one and the decision is recorded here.
  router.get(
    { path: '/ai-agents/actions', validate: false },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        let items: any[] = [];
        let counts: Record<string, number> = {};
        try {
          const { body } = await client.search({
            index: AI_AGENTS_INDEX,
            body: {
              size: 200,
              sort: [{ timestamp: { order: 'desc', unmapped_type: 'date' } }],
              query: { term: { 'kind.keyword': 'action' } },
              aggs: { statuses: { terms: { field: 'status.keyword' } } },
            },
          });
          items = body.hits.hits.map(hit => hit._source);
          for (const bucket of body.aggregations.statuses.buckets) {
            counts[bucket.key] = bucket.doc_count;
          }
        } catch (error) {
          if (error?.meta?.statusCode !== 404) throw error;
        }
        return response.ok({ body: { items, counts } });
      } catch (error) {
        return errorResponse(response, error, 'Could not read the actions.');
      }
    },
  );

  router.post(
    {
      path: '/ai-agents/actions/{id}/decision',
      validate: {
        params: schema.object({
          id: schema.string({
            validate: value =>
              ACTION_ID_PATTERN.test(value) ? undefined : 'invalid action id',
          }),
        }),
        body: schema.object({
          decision: schema.oneOf([
            schema.literal('approve'),
            schema.literal('reject'),
          ]),
          note: schema.string({ maxLength: 500, defaultValue: '' }),
        }),
      },
    },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        const { id } = request.params;
        let current;
        try {
          current = (await client.get({ index: AI_AGENTS_INDEX, id })).body;
        } catch (error) {
          if (error?.meta?.statusCode === 404) {
            return response.notFound({
              body: { message: 'The action does not exist.' },
            });
          }
          throw error;
        }
        if (current._source.kind !== 'action') {
          return response.notFound({
            body: { message: 'The action does not exist.' },
          });
        }
        if (current._source.status !== 'pending') {
          return response.conflict({
            body: {
              message: `The action is already ${current._source.status}.`,
            },
          });
        }
        const user = await context.wazuh.security
          .getCurrentUser(request, context)
          .catch(() => null);
        const decidedAt = new Date().toISOString();
        // Optimistic concurrency: two approvers cannot both decide.
        await client.update({
          index: AI_AGENTS_INDEX,
          id,
          if_seq_no: current._seq_no,
          if_primary_term: current._primary_term,
          refresh: 'wait_for',
          body: {
            doc: {
              status:
                request.body.decision === 'approve' ? 'approved' : 'rejected',
              decidedAt,
              decidedBy: user?.username || 'unknown',
              decisionNote: request.body.note,
            },
          },
        });
        return response.ok({
          body: {
            id,
            status:
              request.body.decision === 'approve' ? 'approved' : 'rejected',
          },
        });
      } catch (error) {
        return errorResponse(response, error, 'Could not record the decision.');
      }
    },
  );

  // Decision summaries of every component, newest first, to rebuild each run.
  router.get(
    {
      path: '/ai-agents/trace',
      validate: {
        query: schema.object({
          limit: schema.number({ min: 1, max: 500, defaultValue: 300 }),
        }),
      },
    },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        let hits: any[] = [];
        try {
          const { body } = await client.search({
            index: AI_AGENTS_INDEX,
            body: {
              size: request.query.limit,
              sort: [{ timestamp: { order: 'desc', unmapped_type: 'date' } }],
              query: { term: { 'kind.keyword': 'decision' } },
            },
          });
          hits = body.hits.hits.map(hit => hit._source);
        } catch (error) {
          if (error?.meta?.statusCode !== 404) throw error;
        }
        return response.ok({
          body: {
            items: hits.map(item => ({
              componentId: item.componentId,
              timestamp: item.timestamp,
              runId: item.runId,
              action: item.action,
              summary: item.summary,
              reason: item.reason,
              status: item.status,
              latencyMs: item.latencyMs,
              tools: item.tools || [],
            })),
          },
        });
      } catch (error) {
        return errorResponse(response, error, 'Could not read the trace.');
      }
    },
  );

  // Per-component execution summary built from what the runtime recorded.
  // A component with no records has never run.
  router.get(
    {
      path: '/ai-agents/activity',
      validate: {
        query: schema.object({
          period: schema.string({
            defaultValue: '24h',
            validate: value =>
              USAGE_PERIODS.some(item => item.value === value)
                ? undefined
                : 'invalid period',
          }),
        }),
      },
    },
    async (context, request, response) => {
      try {
        const client = context.core.opensearch.client.asCurrentUser;
        const period = periodFilter(request.query.period);
        let buckets: any[] = [];
        try {
          const { body } = await client.search({
            index: AI_AGENTS_INDEX,
            body: {
              size: 0,
              query: {
                bool: {
                  filter: [
                    { terms: { 'kind.keyword': ['decision', 'usage'] } },
                    ...period,
                  ],
                },
              },
              aggs: {
                components: {
                  terms: { field: 'componentId.keyword', size: MAX_COMPONENTS },
                  aggs: {
                    decisions: {
                      filter: { term: { 'kind.keyword': 'decision' } },
                      aggs: {
                        statuses: { terms: { field: 'status.keyword' } },
                        runs: { cardinality: { field: 'runId.keyword' } },
                        last: {
                          top_hits: {
                            size: 3,
                            sort: [
                              {
                                timestamp: {
                                  order: 'desc',
                                  unmapped_type: 'date',
                                },
                              },
                            ],
                            _source: [
                              'timestamp',
                              'runId',
                              'action',
                              'summary',
                              'reason',
                              'status',
                              'latencyMs',
                            ],
                          },
                        },
                      },
                    },
                    usage: {
                      filter: { term: { 'kind.keyword': 'usage' } },
                      aggs: {
                        inputTokens: { sum: { field: 'inputTokens' } },
                        outputTokens: { sum: { field: 'outputTokens' } },
                        costUsd: { sum: { field: 'costUsd' } },
                        lastRun: { max: { field: 'timestamp' } },
                      },
                    },
                  },
                },
              },
            },
          });
          buckets = body.aggregations.components.buckets;
        } catch (error) {
          if (error?.meta?.statusCode !== 404) throw error;
        }
        const items = buckets.map(bucket => {
          const statuses: Record<string, number> = {};
          for (const item of bucket.decisions.statuses.buckets) {
            statuses[item.key] = item.doc_count;
          }
          const usage = bucket.usage;
          return {
            componentId: bucket.key,
            decisions: bucket.decisions.doc_count,
            runs: bucket.decisions.runs.value,
            statuses,
            lastActivity:
              usage.lastRun.value_as_string ||
              bucket.decisions.last.hits.hits[0]?._source?.timestamp ||
              null,
            inputTokens: usage.inputTokens.value,
            outputTokens: usage.outputTokens.value,
            costUsd: usage.costUsd.value,
            recent: bucket.decisions.last.hits.hits.map(hit => hit._source),
          };
        });
        return response.ok({
          body: {
            period: request.query.period,
            generatedAt: new Date().toISOString(),
            items,
          },
        });
      } catch (error) {
        return errorResponse(response, error, 'Could not read the activity.');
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
