import React, { useEffect, useState } from 'react';
import {
  EuiBadge,
  EuiBreadcrumbs,
  EuiButton,
  EuiCallOut,
  EuiCode,
  EuiDescribedFormGroup,
  EuiFieldNumber,
  EuiFlexGroup,
  EuiFlexItem,
  EuiForm,
  EuiFormRow,
  EuiLink,
  EuiLoadingSpinner,
  EuiPanel,
  EuiSelect,
  EuiSpacer,
  EuiSwitch,
  EuiText,
  EuiTextArea,
  EuiTitle,
} from '@elastic/eui';
import {
  AI_AGENTS_API_KEY_ENV,
  AI_AGENTS_MODELS,
  AI_AGENTS_PROVIDERS,
  DEFAULT_HARNESS_CONFIG,
  HarnessConfig,
  MAX_OUTPUT_TOKENS,
} from '../../../common/ai-agents';
import NavigationService from '../../react-services/navigation-service';
import { aiAgentsService, errorText } from './services/ai-agents-service';

type Notice = { color: 'success' | 'danger' | 'warning'; text: string } | null;

const number = (value: string) => (value === '' ? 0 : Number(value));

export const Configuration = () => {
  const [config, setConfig] = useState<HarnessConfig>(DEFAULT_HARNESS_CONFIG);
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const navigation = NavigationService.getInstance();

  useEffect(() => {
    aiAgentsService
      .getHarness()
      .then(data => {
        setConfig(data.config);
        setSaved(data.saved);
        setApiKeyConfigured(data.apiKeyConfigured);
      })
      .catch(error =>
        setNotice({
          color: 'danger',
          text: errorText(error, 'Could not load the configuration.'),
        }),
      )
      .finally(() => setLoading(false));
  }, []);

  const update = (patch: Partial<HarnessConfig>) =>
    setConfig(current => ({ ...current, ...patch }));

  const save = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const data = await aiAgentsService.saveHarness(config);
      setConfig(data.config);
      setSaved(true);
      setNotice({ color: 'success', text: 'Configuration saved.' });
    } catch (error) {
      setNotice({
        color: 'danger',
        text: errorText(error, 'Could not save the configuration.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const data = await aiAgentsService.testHarness(config.model);
      setNotice({ color: data.ok ? 'success' : 'warning', text: data.message });
    } catch (error) {
      setNotice({
        color: 'danger',
        text: errorText(error, 'Connection test failed.'),
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className='wzAiAgentsPage'>
        <EuiLoadingSpinner size='xl' />
      </div>
    );
  }

  return (
    <div className='wzAiAgentsPage'>
      <div className='wzAiAgentsHeader'>
        <EuiBreadcrumbs
          responsive={false}
          breadcrumbs={[
            {
              text: 'AI Agents',
              onClick: () => navigation.navigate('/ai-agents'),
            },
            { text: 'Configuration' },
          ]}
        />
        <EuiFlexGroup alignItems='center' justifyContent='spaceBetween'>
          <EuiFlexItem grow={false}>
            <EuiTitle size='l'>
              <h1>Configuration</h1>
            </EuiTitle>
            <EuiText color='subdued' size='s'>
              <p>
                Provider, default models, system limits and safety settings.
                Each component can override the settings that its model
                supports.
              </p>
            </EuiText>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiBadge color={config.enabled ? 'secondary' : 'default'}>
              {config.enabled ? 'Enabled' : 'Disabled'}
            </EuiBadge>
          </EuiFlexItem>
        </EuiFlexGroup>
      </div>

      {notice && (
        <>
          <EuiCallOut
            color={notice.color}
            title={notice.text}
            iconType={notice.color === 'success' ? 'check' : 'alert'}
          />
          <EuiSpacer />
        </>
      )}

      <EuiCallOut
        title='Agents only propose actions'
        iconType='lock'
        color='primary'
      >
        <p>
          Every mitigation or fix suggested by an agent must be approved by a
          person before it runs. This mode cannot be changed. Per-agent settings
          are in{' '}
          <EuiLink onClick={() => navigation.navigate('/ai-agents/agents')}>
            Agents
          </EuiLink>
          .
        </p>
      </EuiCallOut>
      <EuiSpacer />

      <EuiPanel>
        <EuiForm component='form' onSubmit={e => e.preventDefault()}>
          <EuiDescribedFormGroup
            title={<h3>Provider</h3>}
            description='Agents use Claude through the Anthropic API. Alert data is sent to Anthropic only when an agent runs.'
          >
            <EuiFormRow label='Status'>
              <EuiSwitch
                label='Enable AI agents'
                checked={config.enabled}
                onChange={e => update({ enabled: e.target.checked })}
              />
            </EuiFormRow>
            <EuiFormRow label='Default provider'>
              <EuiSelect
                options={AI_AGENTS_PROVIDERS}
                value={config.provider}
                onChange={e =>
                  update({ provider: e.target.value as 'anthropic' })
                }
              />
            </EuiFormRow>
            <EuiFormRow label='Default model'>
              <EuiSelect
                options={AI_AGENTS_MODELS.map(({ value, text }) => ({
                  value,
                  text,
                }))}
                value={config.model}
                onChange={e => update({ model: e.target.value })}
              />
            </EuiFormRow>
            <EuiFormRow
              label='API key status'
              helpText={
                <>
                  Stored as the <EuiCode>{AI_AGENTS_API_KEY_ENV}</EuiCode>{' '}
                  variable of the dashboard server (Kubernetes Secret). It never
                  reaches the browser.
                </>
              }
            >
              <EuiBadge color={apiKeyConfigured ? 'secondary' : 'warning'}>
                {apiKeyConfigured ? 'Configured' : 'Not configured'}
              </EuiBadge>
            </EuiFormRow>
          </EuiDescribedFormGroup>

          <EuiDescribedFormGroup
            title={<h3>Limits</h3>}
            description='Defaults for every component. They keep cost and response time under control.'
          >
            <EuiFormRow
              label='Max output tokens per answer'
              helpText={`${MAX_OUTPUT_TOKENS.min} – ${MAX_OUTPUT_TOKENS.max}`}
            >
              <EuiFieldNumber
                min={MAX_OUTPUT_TOKENS.min}
                max={MAX_OUTPUT_TOKENS.max}
                value={config.maxTokens}
                onChange={e => update({ maxTokens: number(e.target.value) })}
              />
            </EuiFormRow>
            <EuiFormRow
              label='Max tokens per day'
              helpText='1,000 – 100,000,000'
            >
              <EuiFieldNumber
                min={1000}
                max={100000000}
                value={config.maxTokensPerDay}
                onChange={e =>
                  update({ maxTokensPerDay: number(e.target.value) })
                }
              />
            </EuiFormRow>
            <EuiFormRow
              label='Max cost per day (USD)'
              helpText='0.01 – 100,000'
            >
              <EuiFieldNumber
                min={0.01}
                max={100000}
                step={0.01}
                value={config.maxCostPerDayUsd}
                onChange={e =>
                  update({ maxCostPerDayUsd: number(e.target.value) })
                }
              />
            </EuiFormRow>
            <EuiFormRow
              label='Default temperature'
              helpText='0 – 1 (lower is more predictable)'
            >
              <EuiFieldNumber
                min={0}
                max={1}
                step={0.1}
                value={config.temperature}
                onChange={e => update({ temperature: number(e.target.value) })}
              />
            </EuiFormRow>
            <EuiFormRow label='Timeout (seconds)' helpText='5 – 120'>
              <EuiFieldNumber
                min={5}
                max={120}
                value={config.timeoutSeconds}
                onChange={e =>
                  update({ timeoutSeconds: number(e.target.value) })
                }
              />
            </EuiFormRow>
            <EuiFormRow label='Max requests per hour' helpText='1 – 1000'>
              <EuiFieldNumber
                min={1}
                max={1000}
                value={config.maxRequestsPerHour}
                onChange={e =>
                  update({ maxRequestsPerHour: number(e.target.value) })
                }
              />
            </EuiFormRow>
          </EuiDescribedFormGroup>

          <EuiDescribedFormGroup
            title={<h3>Safety</h3>}
            description='Rules applied to every agent.'
          >
            <EuiFormRow label='Human approval'>
              <EuiBadge color='primary' iconType='lock'>
                Required for every proposed action
              </EuiBadge>
            </EuiFormRow>
            <EuiFormRow label='Data protection'>
              <EuiSwitch
                label='Redact sensitive data (passwords, tokens, emails) before sending'
                checked={config.redactSensitiveData}
                onChange={e =>
                  update({ redactSensitiveData: e.target.checked })
                }
              />
            </EuiFormRow>
            <EuiFormRow
              label='Base instructions'
              helpText={`${config.systemPrompt.length} / 8000`}
            >
              <EuiTextArea
                rows={6}
                value={config.systemPrompt}
                onChange={e => update({ systemPrompt: e.target.value })}
              />
            </EuiFormRow>
          </EuiDescribedFormGroup>

          <EuiSpacer />
          <EuiFlexGroup justifyContent='flexEnd' gutterSize='s'>
            <EuiFlexItem grow={false}>
              <EuiButton
                onClick={test}
                isDisabled={busy || !apiKeyConfigured}
                iconType='link'
              >
                Test connection
              </EuiButton>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiButton fill onClick={save} isLoading={busy} iconType='save'>
                {saved ? 'Save changes' : 'Save configuration'}
              </EuiButton>
            </EuiFlexItem>
          </EuiFlexGroup>
        </EuiForm>
      </EuiPanel>
    </div>
  );
};
