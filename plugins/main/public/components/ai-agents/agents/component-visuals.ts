import {
  AgentComponent,
  AI_AGENTS_MODELS,
  ComponentType,
  HarnessConfig,
  MAX_OUTPUT_TOKENS,
} from '../../../../common/ai-agents';

/** Discreet badge colors per component type (EUI badges accept hex colors). */
export const TYPE_VISUALS: Record<
  ComponentType,
  { icon: string; color: string }
> = {
  head: { icon: 'compute', color: '#BFDBFE' },
  harness: { icon: 'securitySignal', color: '#A7F3D0' },
  orchestrator: { icon: 'merge', color: '#DDD6FE' },
  agent: { icon: 'package', color: '#C7D7FE' },
};

export const modelInfo = (model: string | null) =>
  AI_AGENTS_MODELS.find(item => item.value === model);

export interface EffectiveSettings {
  model: string;
  temperature: number;
  maxTokens: number;
  supportsTemperature: boolean;
}

/** The values a component really uses: its own or the global default. */
export const effectiveSettings = (
  component: AgentComponent,
  defaults: HarnessConfig,
): EffectiveSettings => {
  const model = component.model ?? defaults.model;
  return {
    model,
    temperature: component.temperature ?? defaults.temperature,
    maxTokens: component.maxTokens ?? defaults.maxTokens,
    supportsTemperature: modelInfo(model)?.supportsTemperature ?? false,
  };
};

export const modelLabel = (
  component: AgentComponent,
  defaults: HarnessConfig,
): string =>
  component.deterministic
    ? 'No model'
    : modelInfo(effectiveSettings(component, defaults).model)?.shortName ??
      'Unknown model';

export interface ComponentErrors {
  name?: string;
  description?: string;
  maxTokens?: string;
  temperature?: string;
}

export const validateComponent = (
  component: AgentComponent,
  others: AgentComponent[],
): ComponentErrors => {
  const errors: ComponentErrors = {};
  const name = component.name.trim();
  if (name.length < 2 || name.length > 50) {
    errors.name = 'Use between 2 and 50 characters.';
  } else if (
    others.some(other => other.name.trim().toLowerCase() === name.toLowerCase())
  ) {
    errors.name = 'Another component already uses this name.';
  }
  if (component.description.length > 300) {
    errors.description = 'Use up to 300 characters.';
  }
  if (
    component.maxTokens !== null &&
    (!Number.isInteger(component.maxTokens) ||
      component.maxTokens < MAX_OUTPUT_TOKENS.min ||
      component.maxTokens > MAX_OUTPUT_TOKENS.max)
  ) {
    errors.maxTokens = `Use a whole number from ${MAX_OUTPUT_TOKENS.min} to ${MAX_OUTPUT_TOKENS.max}.`;
  }
  if (
    component.temperature !== null &&
    (component.temperature < 0 || component.temperature > 1)
  ) {
    errors.temperature = 'Use a value from 0 to 1.';
  }
  return errors;
};

export const slugify = (name: string): string =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'agent';

export const uniqueComponentId = (
  name: string,
  components: AgentComponent[],
): string => {
  const taken = new Set(components.map(component => component.id));
  const base = slugify(name);
  let id = base;
  let counter = 2;
  while (taken.has(id)) id = `${base}-${counter++}`;
  return id;
};
