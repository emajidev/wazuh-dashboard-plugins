import React, { useMemo, useState } from 'react';
import {
  EuiButton,
  EuiButtonEmpty,
  EuiFieldNumber,
  EuiFieldText,
  EuiForm,
  EuiFormRow,
  EuiModal,
  EuiModalBody,
  EuiModalFooter,
  EuiModalHeader,
  EuiModalHeaderTitle,
  EuiRange,
  EuiSelect,
  EuiSwitch,
  EuiTextArea,
} from '@elastic/eui';
import {
  AgentComponent,
  AI_AGENTS_MODELS,
  HarnessConfig,
  MAX_OUTPUT_TOKENS,
} from '../../../../common/ai-agents';
import {
  effectiveSettings,
  modelInfo,
  uniqueComponentId,
  validateComponent,
} from './component-visuals';

interface Props {
  components: AgentComponent[];
  defaults: HarnessConfig;
  busy: boolean;
  onCancel: () => void;
  onCreate: (component: AgentComponent) => void;
}

export const AddAgentModal = ({
  components,
  defaults,
  busy,
  onCancel,
  onCreate,
}: Props) => {
  const [draft, setDraft] = useState<AgentComponent>({
    id: '',
    name: '',
    type: 'agent',
    description: '',
    enabled: true,
    deterministic: false,
    engine: '',
    rules: [],
    provider: 'anthropic',
    model: null,
    temperature: null,
    maxTokens: null,
  });
  const [submitted, setSubmitted] = useState(false);

  const errors = useMemo(() => validateComponent(draft, components), [
    draft,
    components,
  ]);
  const shown = submitted ? errors : {};
  const update = (patch: Partial<AgentComponent>) =>
    setDraft(current => ({ ...current, ...patch }));
  const effective = effectiveSettings(draft, defaults);
  const defaultModel = modelInfo(defaults.model)?.text ?? defaults.model;

  const submit = () => {
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    onCreate({
      ...draft,
      name: draft.name.trim(),
      id: uniqueComponentId(draft.name, components),
    });
  };

  return (
    <EuiModal onClose={onCancel} initialFocus='[name=agentName]'>
      <EuiModalHeader>
        <EuiModalHeaderTitle>
          <h2>Add agent</h2>
        </EuiModalHeaderTitle>
      </EuiModalHeader>
      <EuiModalBody>
        <EuiForm
          component='form'
          id='wz-add-agent-form'
          onSubmit={event => {
            event.preventDefault();
            submit();
          }}
        >
          <EuiFormRow
            label='Name'
            isInvalid={!!shown.name}
            error={shown.name}
          >
            <EuiFieldText
              name='agentName'
              value={draft.name}
              isInvalid={!!shown.name}
              onChange={event => update({ name: event.target.value })}
            />
          </EuiFormRow>
          <EuiFormRow
            label='Description'
            isInvalid={!!shown.description}
            error={shown.description}
          >
            <EuiTextArea
              rows={3}
              value={draft.description}
              isInvalid={!!shown.description}
              onChange={event => update({ description: event.target.value })}
            />
          </EuiFormRow>
          <EuiFormRow
            label='Model'
            helpText='Choose “Default” to follow the Configuration.'
          >
            <EuiSelect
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
            helpText={
              effective.supportsTemperature
                ? 'Move the slider to override the default.'
                : 'The selected model does not support temperature.'
            }
          >
            <EuiRange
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
          </EuiFormRow>
          <EuiFormRow
            label='Max output tokens'
            isInvalid={!!shown.maxTokens}
            error={shown.maxTokens}
            helpText={`Leave empty to use the default (${defaults.maxTokens}). ${MAX_OUTPUT_TOKENS.min} – ${MAX_OUTPUT_TOKENS.max}.`}
          >
            <EuiFieldNumber
              placeholder={String(defaults.maxTokens)}
              value={draft.maxTokens ?? ''}
              isInvalid={!!shown.maxTokens}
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
          <EuiFormRow>
            <EuiSwitch
              label='Enabled'
              checked={draft.enabled}
              onChange={event => update({ enabled: event.target.checked })}
            />
          </EuiFormRow>
        </EuiForm>
      </EuiModalBody>
      <EuiModalFooter>
        <EuiButtonEmpty onClick={onCancel}>Cancel</EuiButtonEmpty>
        <EuiButton
          fill
          type='submit'
          form='wz-add-agent-form'
          isLoading={busy}
        >
          Add agent
        </EuiButton>
      </EuiModalFooter>
    </EuiModal>
  );
};
