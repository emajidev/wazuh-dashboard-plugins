import React, { useEffect, useState } from 'react';
import {
  EuiBadge,
  EuiButton,
  EuiCallOut,
  EuiCode,
  EuiDescribedFormGroup,
  EuiFieldNumber,
  EuiFlexGroup,
  EuiFlexItem,
  EuiForm,
  EuiFormRow,
  EuiLoadingSpinner,
  EuiPage,
  EuiPageBody,
  EuiPanel,
  EuiSelect,
  EuiSpacer,
  EuiSwitch,
  EuiText,
  EuiTextArea,
  EuiTitle,
} from '@elastic/eui';
import { WzRequest } from '../../react-services/wz-request';
import {
  AI_AGENTS_API_KEY_ENV,
  AI_AGENTS_MODELS,
  DEFAULT_HARNESS_CONFIG,
  HarnessConfig,
} from '../../../common/ai-agents';

type Notice = { color: 'success' | 'danger' | 'warning'; text: string } | null;

const errorText = (error: any, fallback: string) =>
  error?.message || error?.data?.message || fallback;

export const AiAgents = () => {
  const [config, setConfig] = useState<HarnessConfig>(DEFAULT_HARNESS_CONFIG);
  const [apiKeyConfigured, setApiKeyConfigured] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    WzRequest.genericReq('GET', '/ai-agents/harness')
      .then(({ data }) => {
        setConfig(data.config);
        setSaved(data.saved);
        setApiKeyConfigured(data.apiKeyConfigured);
      })
      .catch(error =>
        setNotice({
          color: 'danger',
          text: errorText(error, 'Could not load the harness.'),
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
      const { updatedAt, ...body } = config as any;
      const { data } = await WzRequest.genericReq(
        'PUT',
        '/ai-agents/harness',
        body,
      );
      setConfig(data.config);
      setSaved(true);
      setNotice({ color: 'success', text: 'Harness configuration saved.' });
    } catch (error) {
      setNotice({
        color: 'danger',
        text: errorText(error, 'Could not save the harness.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const { data } = await WzRequest.genericReq(
        'POST',
        '/ai-agents/harness/test',
        { model: config.model },
      );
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

  const number = (value: string) => (value === '' ? 0 : Number(value));

  if (loading) {
    return (
      <EuiPage>
        <EuiPageBody>
          <EuiLoadingSpinner size='xl' />
        </EuiPageBody>
      </EuiPage>
    );
  }

  return (
    <EuiPage>
      <EuiPageBody>
        <EuiFlexGroup alignItems='center' justifyContent='spaceBetween'>
          <EuiFlexItem grow={false}>
            <EuiTitle size='l'>
              <h1>AI Agents · Harness</h1>
            </EuiTitle>
            <EuiText color='subdued' size='s'>
              <p>
                Shared settings for every AI agent: model, limits and safety
                rules.
              </p>
            </EuiText>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiBadge color={config.enabled ? 'secondary' : 'default'}>
              {config.enabled ? 'Enabled' : 'Disabled'}
            </EuiBadge>
          </EuiFlexItem>
        </EuiFlexGroup>
        <EuiSpacer />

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
            person before it runs. This mode cannot be changed.
          </p>
        </EuiCallOut>
        <EuiSpacer />

        <EuiPanel>
          <EuiForm component='form' onSubmit={e => e.preventDefault()}>
            <EuiDescribedFormGroup
              title={<h3>Provider</h3>}
              description={
                <>
                  Agents use Claude through the Anthropic API. Alert data is
                  sent to Anthropic only when an agent runs.
                </>
              }
            >
              <EuiFormRow label='Status'>
                <EuiSwitch
                  label='Enable AI agents'
                  checked={config.enabled}
                  onChange={e => update({ enabled: e.target.checked })}
                />
              </EuiFormRow>
              <EuiFormRow label='Model'>
                <EuiSelect
                  options={AI_AGENTS_MODELS}
                  value={config.model}
                  onChange={e => update({ model: e.target.value })}
                />
              </EuiFormRow>
              <EuiFormRow
                label='API key'
                helpText={
                  <>
                    Stored as the <EuiCode>{AI_AGENTS_API_KEY_ENV}</EuiCode>{' '}
                    variable of the dashboard (Kubernetes Secret). It is never
                    shown or saved here.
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
              description='Keep cost and response time under control.'
            >
              <EuiFormRow label='Max tokens per answer' helpText='256 – 8192'>
                <EuiFieldNumber
                  min={256}
                  max={8192}
                  value={config.maxTokens}
                  onChange={e => update({ maxTokens: number(e.target.value) })}
                />
              </EuiFormRow>
              <EuiFormRow label='Temperature' helpText='0 – 1 (lower is more predictable)'>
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
                <EuiButton
                  fill
                  onClick={save}
                  isLoading={busy}
                  iconType='save'
                >
                  {saved ? 'Save changes' : 'Save configuration'}
                </EuiButton>
              </EuiFlexItem>
            </EuiFlexGroup>
          </EuiForm>
        </EuiPanel>
      </EuiPageBody>
    </EuiPage>
  );
};
