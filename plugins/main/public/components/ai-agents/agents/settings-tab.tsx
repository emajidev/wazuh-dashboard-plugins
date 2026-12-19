import React, { useEffect, useMemo, useState } from 'react';
import {
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiFieldNumber,
  EuiFieldText,
  EuiFlexGroup,
  EuiFlexItem,
  EuiForm,
  EuiFormRow,
  EuiRange,
  EuiSelect,
  EuiSpacer,
  EuiSwitch,
  EuiText,
  EuiTextArea,
} from '@elastic/eui';
import {
  AgentComponent,
  AI_AGENTS_MODELS,
  AI_AGENTS_PROVIDERS,
  COMPONENT_TYPES,
  HarnessConfig,
  MAX_OUTPUT_TOKENS,
} from '../../../../common/ai-agents';
import {
  effectiveSettings,
  modelInfo,
  validateComponent,
} from './component-visuals';

interface Props {
  component: AgentComponent;
  others: AgentComponent[];
  defaults: HarnessConfig;
  busy: boolean;
  onApply: (component: AgentComponent) => void;
}

export const SettingsTab = ({
  component,
  others,
  defaults,
  busy,
  onApply,
}: Props) => {
  const [draft, setDraft] = useState<AgentComponent>(component);
  useEffect(() => setDraft(component), [component]);

  const errors = useMemo(
    () => validateComponent(draft, others),
    [draft, others],
  );
  const changed = JSON.stringify(draft) !== JSON.stringify(component);
  const invalid = Object.keys(errors).length > 0;
  const update = (patch: Partial<AgentComponent>) =>
    setDraft(current => ({ ...current, ...patch }));

  const effective = effectiveSettings(draft, defaults);
  const defaultModel = modelInfo(defaults.model)?.text ?? defaults.model;

  return (
    <EuiForm
      component='form'
      onSubmit={event => {
        event.preventDefault();
        if (changed && !invalid) onApply({ ...draft, name: draft.name.trim() });
      }}
    >
      <EuiFormRow label='Name' isInvalid={!!errors.name} error={errors.name}>
        <EuiFieldText
          compressed
          value={draft.name}
          isInvalid={!!errors.name}
          onChange={event => update({ name: event.target.value })}
        />
      </EuiFormRow>

      <EuiFormRow label='Type' helpText='The type of a component is fixed.'>
        <EuiFieldText
          compressed
          disabled
          value={COMPONENT_TYPES[draft.type].label}
        />
      </EuiFormRow>

      <EuiFormRow
        label='Description'
        isInvalid={!!errors.description}
        error={errors.description}
      >
        <EuiTextArea
          compressed
          rows={3}
          value={draft.description}
          isInvalid={!!errors.description}
          onChange={event => update({ description: event.target.value })}
        />
      </EuiFormRow>

      {draft.deterministic ? (
        <>
          <EuiCallOut
            size='s'
            iconType='securitySignal'
            title={`Deterministic component · ${draft.engine}`}
          >
            <p>
              It runs fixed rules and never calls a model, so it has no model or
              temperature settings.
            </p>
          </EuiCallOut>
          <EuiSpacer size='s' />
          <EuiText size='s'>
            <h4>Validation rules</h4>
            <ul>
              {draft.rules.map(rule => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </EuiText>
        </>
      ) : (
        <>
          <EuiFormRow label='Provider'>
            <EuiSelect
              compressed
              options={AI_AGENTS_PROVIDERS}
              value={draft.provider}
              onChange={event =>
                update({ provider: event.target.value as 'anthropic' })
              }
            />
          </EuiFormRow>

          <EuiFormRow
            label='Model'
            helpText='Choose “Default” to follow the Configuration.'
          >
            <EuiSelect
              compressed
              options={[
                { value: '', text: `Default (${defaultModel})` },
                ...AI_AGENTS_MODELS.map(({ value, text }) => ({ value, text })),
              ]}
              value={draft.model ?? ''}
              onChange={event => update({ model: event.target.value || null })}
            />
          </EuiFormRow>

          <EuiFormRow
            label={`Temperature${
              draft.temperature === null ? ' (default)' : ''
            }`}
            isInvalid={!!errors.temperature}
            error={errors.temperature}
            helpText={
              effective.supportsTemperature
                ? 'Lower values are more predictable.'
                : 'The selected model does not support temperature.'
            }
          >
            <EuiFlexGroup gutterSize='s' alignItems='center' responsive={false}>
              <EuiFlexItem>
                <EuiRange
                  compressed
                  showInput
                  min={0}
                  max={1}
                  step={0.1}
                  disabled={!effective.supportsTemperature}
                  value={effective.temperature}
                  onChange={event =>
                    update({ temperature: Number(event.currentTarget.value) })
                  }
                />
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiButtonEmpty
                  size='xs'
                  isDisabled={draft.temperature === null}
                  onClick={() => update({ temperature: null })}
                >
                  Use default
                </EuiButtonEmpty>
              </EuiFlexItem>
            </EuiFlexGroup>
          </EuiFormRow>

          <EuiFormRow
            label='Max output tokens'
            isInvalid={!!errors.maxTokens}
            error={errors.maxTokens}
            helpText={`Leave empty to use the default (${defaults.maxTokens}). ${MAX_OUTPUT_TOKENS.min} – ${MAX_OUTPUT_TOKENS.max}.`}
          >
            <EuiFieldNumber
              compressed
              placeholder={String(defaults.maxTokens)}
              value={draft.maxTokens ?? ''}
              isInvalid={!!errors.maxTokens}
              onChange={event =>
                update({
                  maxTokens:
                    event.target.value === ''
                      ? null
                      : Number(event.target.value),
                })
              }
            />
          </EuiFormRow>
        </>
      )}

      <EuiFormRow label='Status'>
        <EuiSwitch
          label='Enabled'
          checked={draft.enabled}
          onChange={event => update({ enabled: event.target.checked })}
        />
      </EuiFormRow>

      <EuiSpacer size='m' />
      <EuiButton
        fill
        type='submit'
        isLoading={busy}
        isDisabled={!changed || invalid}
      >
        Apply changes
      </EuiButton>
    </EuiForm>
  );
};
