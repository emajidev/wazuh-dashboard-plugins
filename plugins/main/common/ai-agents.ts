/*
 * Shared definitions for the AI Agents harness configuration.
 * The Anthropic API key is never stored here: it is read on the server from
 * the ANTHROPIC_API_KEY environment variable (a Kubernetes Secret).
 */
export const AI_AGENTS_INDEX = 'wazuh-ai-agents';
export const AI_AGENTS_HARNESS_DOC_ID = 'harness';
export const AI_AGENTS_API_KEY_ENV = 'ANTHROPIC_API_KEY';

export const AI_AGENTS_MODELS = [
  { value: 'claude-opus-5-5', text: 'Claude Opus 5.5' },
  { value: 'claude-sonnet-5-5', text: 'Claude Sonnet 5.5' },
  { value: 'claude-haiku-5-5', text: 'Claude Haiku 5.5' },
];

/** Agents only propose actions; a person approves each one. */
export const AI_AGENTS_APPROVAL_MODE = 'propose_only';

export interface HarnessConfig {
  enabled: boolean;
  provider: 'anthropic';
  model: string;
  approvalMode: typeof AI_AGENTS_APPROVAL_MODE;
  maxTokens: number;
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
  temperature: 0.2,
  timeoutSeconds: 60,
  maxRequestsPerHour: 60,
  redactSensitiveData: true,
  systemPrompt:
    'You are a security analyst assistant for Wazuh. Analyze the alerts you receive and propose concrete, reversible mitigation steps. Never execute actions: every proposal must be approved by a person.',
};
