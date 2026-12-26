/*
 * Shared definitions for AI Agents.
 * The Anthropic API key is never stored here: it is read on the server from
 * the ANTHROPIC_API_KEY environment variable (a Kubernetes Secret).
 */
export const AI_AGENTS_INDEX = 'wazuh-ai-agents';
export const AI_AGENTS_HARNESS_DOC_ID = 'harness';
export const AI_AGENTS_COMPONENTS_DOC_ID = 'components';
export const AI_AGENTS_FLOW_DOC_ID = 'flow';
export const AI_AGENTS_API_KEY_ENV = 'ANTHROPIC_API_KEY';

export const AI_AGENTS_MODELS = [
  {
    value: 'claude-opus-5-5',
    text: 'Claude Opus 5.5',
    shortName: 'Claude Opus',
    supportsTemperature: true,
  },
  {
    value: 'claude-sonnet-5-5',
    text: 'Claude Sonnet 5.5',
    shortName: 'Claude Sonnet',
    supportsTemperature: true,
  },
  {
    value: 'claude-haiku-5-5',
    text: 'Claude Haiku 5.5',
    shortName: 'Claude Haiku',
    supportsTemperature: true,
  },
];

export const AI_AGENTS_PROVIDERS = [{ value: 'anthropic', text: 'Anthropic' }];

/** Agents only propose actions; a person approves each one. */
export const AI_AGENTS_APPROVAL_MODE = 'propose_only';

export const MAX_OUTPUT_TOKENS = { min: 256, max: 8192 };

export interface HarnessConfig {
  enabled: boolean;
  provider: 'anthropic';
  model: string;
  approvalMode: typeof AI_AGENTS_APPROVAL_MODE;
  maxTokens: number;
  maxTokensPerDay: number;
  maxCostPerDayUsd: number;
  temperature: number;
  timeoutSeconds: number;
  maxRequestsPerHour: number;
  redactSensitiveData: boolean;
  systemPrompt: string;
}

export const DEFAULT_HARNESS_CONFIG: HarnessConfig = {
  enabled: false,
  provider: 'anthropic',
  model: 'claude-sonnet-5-5',
  approvalMode: AI_AGENTS_APPROVAL_MODE,
  maxTokens: 2048,
  maxTokensPerDay: 500000,
  maxCostPerDayUsd: 5,
  temperature: 0.2,
  timeoutSeconds: 60,
  maxRequestsPerHour: 60,
  redactSensitiveData: true,
  systemPrompt:
    'You are a security analyst assistant for Wazuh. Analyze the alerts you receive and propose concrete, reversible mitigation steps. Never execute actions: every proposal must be approved by a person.',
};

/* ------------------------------ Components ------------------------------ */

export type ComponentType = 'head' | 'harness' | 'orchestrator' | 'agent';

export const COMPONENT_TYPES: Record<
  ComponentType,
  { label: string; plural: string }
> = {
  head: { label: 'Head', plural: 'Heads' },
  harness: { label: 'Harness', plural: 'Harnesses' },
  orchestrator: { label: 'Orchestrator', plural: 'Orchestrators' },
  agent: { label: 'Agent', plural: 'Agents' },
};

export const COMPONENT_TYPE_ORDER: ComponentType[] = [
  'head',
  'harness',
  'orchestrator',
  'agent',
];

export interface AgentComponent {
  id: string;
  name: string;
  type: ComponentType;
  description: string;
  enabled: boolean;
  /** Deterministic components run fixed rules and never call a model. */
  deterministic: boolean;
  /** Short label of the engine of a deterministic component. */
  engine: string;
  /** Validation rules of a deterministic component (read only). */
  rules: string[];
  provider: 'anthropic';
  /** null = use the default model of the Configuration. */
  model: string | null;
  /** null = use the default temperature of the Configuration. */
  temperature: number | null;
  /** null = use the default max output tokens of the Configuration. */
  maxTokens: number | null;
}

export const COMPONENT_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;
export const MAX_COMPONENTS = 60;

const modelComponent = (
  id: string,
  name: string,
  type: ComponentType,
  description: string,
  model: string,
  temperature: number | null = null,
): AgentComponent => ({
  id,
  name,
  type,
  description,
  enabled: true,
  deterministic: false,
  engine: '',
  rules: [],
  provider: 'anthropic',
  model,
  temperature,
  maxTokens: null,
});

const ruleComponent = (
  id: string,
  name: string,
  type: ComponentType,
  description: string,
  engine: string,
  rules: string[],
): AgentComponent => ({
  id,
  name,
  type,
  description,
  enabled: true,
  deterministic: true,
  engine,
  rules,
  provider: 'anthropic',
  model: null,
  temperature: null,
  maxTokens: null,
});

export const DEFAULT_COMPONENTS: AgentComponent[] = [
  modelComponent(
    'alert-head',
    'Alert head',
    'head',
    'Receives new alerts and prepares them for the flow.',
    'claude-haiku-5-5',
  ),
  modelComponent(
    'analysis-head',
    'Analysis head',
    'head',
    'Enriches an alert with the context needed for its analysis.',
    'claude-haiku-5-5',
  ),
  ruleComponent(
    'security-harness',
    'Security harness',
    'harness',
    'Checks every proposed action against the security policy.',
    'Policy engine',
    [
      'Agents may only propose actions; none runs without human approval.',
      'Block any proposal that targets an asset outside the alert scope.',
      'Block irreversible actions that have no rollback step.',
    ],
  ),
  ruleComponent(
    'review-harness',
    'Review harness',
    'harness',
    'Validates the structure and completeness of an agent output.',
    'Validation',
    [
      'The output must follow the expected schema.',
      'Every proposal must include a reason and a rollback step.',
    ],
  ),
  modelComponent(
    'incident-orchestrator',
    'Incident orchestrator',
    'orchestrator',
    'Coordinates the agents that handle an incident.',
    'claude-sonnet-5-5',
    0.3,
  ),
  modelComponent(
    'alert-triage',
    'Alert triage',
    'agent',
    'Classifies the severity of an alert and decides if it needs analysis.',
    'claude-haiku-5-5',
  ),
  modelComponent(
    'threat-analysis',
    'Threat analysis',
    'agent',
    'Analyzes an alert and proposes reversible mitigation steps.',
    'claude-sonnet-5-5',
  ),
  modelComponent(
    'report-writer',
    'Report writer',
    'agent',
    'Writes the incident report for the security team.',
    'claude-haiku-5-5',
  ),
];

/* --------------------------------- Flow --------------------------------- */

export interface FlowNode {
  id: string;
  componentId: string;
  x: number;
  y: number;
}

export interface FlowEdge {
  id: string;
  from: string;
  to: string;
}

export interface Flow {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export const MAX_FLOW_NODES = 200;
export const MAX_FLOW_EDGES = 400;

export const DEFAULT_FLOW: Flow = {
  nodes: [
    { id: 'n-alert-head', componentId: 'alert-head', x: 40, y: 60 },
    {
      id: 'n-incident-orchestrator',
      componentId: 'incident-orchestrator',
      x: 380,
      y: 60,
    },
    {
      id: 'n-security-harness',
      componentId: 'security-harness',
      x: 720,
      y: 60,
    },
    { id: 'n-threat-analysis', componentId: 'threat-analysis', x: 380, y: 240 },
  ],
  edges: [
    { id: 'e-1', from: 'n-alert-head', to: 'n-incident-orchestrator' },
    { id: 'e-2', from: 'n-incident-orchestrator', to: 'n-security-harness' },
    { id: 'e-3', from: 'n-security-harness', to: 'n-threat-analysis' },
  ],
};

/* ---------------------------- Usage and decisions ---------------------------- */

/** Recorded by the agent runtime. Nothing here is estimated or simulated. */
export interface UsageRecord {
  timestamp: string;
  runId: string;
  cpuPercent: number | null;
  ramMb: number | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  executionMs: number;
}

export type DecisionStatus = 'completed' | 'blocked' | 'failed' | 'pending';

export interface DecisionRecord {
  timestamp: string;
  runId: string;
  action: string;
  summary: string;
  reason: string;
  status: DecisionStatus;
  latencyMs: number;
  tools: string[];
}

/** pending is waiting for a person; blocked failed a harness rule. */
export type ActionStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'blocked'
  | 'dismissed';

export interface ActionProposal {
  title: string;
  description: string;
  steps: string[];
  rollback: string;
  risk: 'low' | 'medium' | 'high';
  target: string;
}

/** A remediation proposed by the agents. Approving it does not run it. */
export interface ActionRecord {
  actionId: string;
  status: ActionStatus;
  agentId: string;
  agentName: string;
  os: string;
  packageName: string;
  packageVersion: string;
  severity: string;
  cves: { id: string; severity: string; score: number | null }[];
  proposal: ActionProposal | null;
  reason: string;
  runId: string;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionNote: string;
}

export interface UsageSummary {
  runs: { runId: string; timestamp: string }[];
  records: number;
  cpuPercent: number | null;
  ramMb: number | null;
  peakRamMb: number | null;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  executionMs: number;
}

export const USAGE_PERIODS = [
  { value: 'all', text: 'All time', hours: 0 },
  { value: '1h', text: 'Last hour', hours: 1 },
  { value: '24h', text: 'Last 24 hours', hours: 24 },
  { value: '7d', text: 'Last 7 days', hours: 24 * 7 },
  { value: '30d', text: 'Last 30 days', hours: 24 * 30 },
];
