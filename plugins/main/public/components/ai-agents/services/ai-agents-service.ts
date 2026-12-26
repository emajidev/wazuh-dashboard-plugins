import { WzRequest } from '../../../react-services/wz-request';
import {
  ActionRecord,
  AgentComponent,
  DecisionRecord,
  Flow,
  HarnessConfig,
  UsageSummary,
} from '../../../../common/ai-agents';

const BASE = '/ai-agents';

export interface HarnessResponse {
  config: HarnessConfig;
  saved: boolean;
  apiKeyConfigured: boolean;
}

export interface WorkspaceResponse {
  components: AgentComponent[];
  flow: Flow;
  saved: { components: boolean; flow: boolean };
}

export interface ComponentActivity {
  componentId: string;
  decisions: number;
  runs: number;
  statuses: Record<string, number>;
  lastActivity: string | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  recent: Partial<DecisionRecord>[];
}

export interface ActivityResponse {
  period: string;
  generatedAt: string;
  items: ComponentActivity[];
}

export const errorText = (error: any, fallback: string): string =>
  error?.message || error?.data?.message || fallback;

const request = async <T>(
  method: string,
  path: string,
  body?: object,
): Promise<T> => {
  const { data } = await WzRequest.genericReq(method, `${BASE}${path}`, body);
  return data as T;
};

export const aiAgentsService = {
  getHarness: () => request<HarnessResponse>('GET', '/harness'),

  saveHarness: (config: HarnessConfig) => {
    const { updatedAt, ...body } = config as any;
    return request<HarnessResponse>('PUT', '/harness', body);
  },

  testHarness: (model: string) =>
    request<{ ok: boolean; message: string }>('POST', '/harness/test', {
      model,
    }),

  getWorkspace: () => request<WorkspaceResponse>('GET', '/workspace'),

  saveComponents: (components: AgentComponent[]) =>
    request<{ components: AgentComponent[] }>('PUT', '/workspace/components', {
      components,
    }),

  saveFlow: (flow: Flow) =>
    request<{ flow: Flow }>('PUT', '/workspace/flow', { flow }),

  getUsage: (componentId: string, period: string, runId?: string) =>
    request<{ available: boolean; usage: UsageSummary }>(
      'GET',
      `/components/${encodeURIComponent(
        componentId,
      )}/usage?period=${encodeURIComponent(period)}${
        runId ? `&runId=${encodeURIComponent(runId)}` : ''
      }`,
    ),

  getActions: () =>
    request<{ items: ActionRecord[]; counts: Record<string, number> }>(
      'GET',
      '/actions',
    ),

  decideAction: (id: string, decision: 'approve' | 'reject', note: string) =>
    request<{ id: string; status: string }>(
      'POST',
      `/actions/${encodeURIComponent(id)}/decision`,
      { decision, note },
    ),

  getTrace: () =>
    request<{ items: (DecisionRecord & { componentId: string })[] }>(
      'GET',
      '/trace',
    ),

  getActivity: (period: string) =>
    request<ActivityResponse>(
      'GET',
      `/activity?period=${encodeURIComponent(period)}`,
    ),

  getDecisions: (componentId: string) =>
    request<{ items: DecisionRecord[] }>(
      'GET',
      `/components/${encodeURIComponent(componentId)}/decisions`,
    ),
};
