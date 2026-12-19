import React, { useEffect, useState } from 'react';
import {
  EuiCallOut,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFormRow,
  EuiIcon,
  EuiLink,
  EuiLoadingContent,
  EuiPanel,
  EuiProgress,
  EuiSelect,
  EuiSpacer,
  EuiText,
} from '@elastic/eui';
import {
  AgentComponent,
  HarnessConfig,
  UsageSummary,
  USAGE_PERIODS,
} from '../../../../common/ai-agents';
import { aiAgentsService, errorText } from '../services/ai-agents-service';
import { effectiveSettings, modelInfo } from './component-visuals';
import { DecisionItem, formatDuration, useDecisions } from './decision-log-tab';

interface Props {
  component: AgentComponent;
  defaults: HarnessConfig;
  onViewAll: () => void;
}

const number = (value: number) => value.toLocaleString();

const Metric = ({
  icon,
  label,
  value,
  bar,
}: {
  icon: string;
  label: string;
  value: string;
  bar?: number | null;
}) => (
  <div className='wzAiAgentsMetric'>
    <EuiIcon type={icon} />
    <span>{label}</span>
    {bar === undefined ? (
      <span />
    ) : bar === null ? (
      <EuiText size='xs' color='subdued'>
        Not recorded
      </EuiText>
    ) : (
      <EuiProgress value={bar} max={100} size='m' color='primary' />
    )}
    <span className='wzAiAgentsMetric__value'>{value}</span>
  </div>
);

export const UsageTab = ({ component, defaults, onViewAll }: Props) => {
  const [period, setPeriod] = useState('all');
  const [runId, setRunId] = useState('');
  const [runs, setRuns] = useState<UsageSummary['runs']>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [error, setError] = useState('');
  const decisions = useDecisions(component.id);

  // The run list belongs to the component and period, not to a single run.
  useEffect(() => {
    setRunId('');
    setRuns([]);
  }, [component.id, period]);

  useEffect(() => {
    let active = true;
    setUsage(null);
    setError('');
    aiAgentsService
      .getUsage(component.id, period, runId || undefined)
      .then(data => {
        if (!active) return;
        setUsage(data.available ? data.usage : null);
        if (!runId) setRuns(data.usage.runs.slice(0, 50));
        if (!data.available) setError('');
      })
      .catch(
        failure =>
          active && setError(errorText(failure, 'Could not load the usage.')),
      );
    return () => {
      active = false;
    };
  }, [component.id, period, runId]);

  const loading = usage === null && !error && runs.length === 0;
  const effective = effectiveSettings(component, defaults);
  const peakRam = usage?.peakRamMb ?? null;

  return (
    <>
      <EuiFlexGroup gutterSize='s' responsive={false}>
        <EuiFlexItem>
          <EuiFormRow label='Period' display='rowCompressed'>
            <EuiSelect
              compressed
              options={USAGE_PERIODS.map(({ value, text }) => ({
                value,
                text,
              }))}
              value={period}
              onChange={event => setPeriod(event.target.value)}
            />
          </EuiFormRow>
        </EuiFlexItem>
        <EuiFlexItem>
          <EuiFormRow label='Run' display='rowCompressed'>
            <EuiSelect
              compressed
              disabled={runs.length === 0}
              options={[
                { value: '', text: 'All runs' },
                ...runs.map(run => ({ value: run.runId, text: run.runId })),
              ]}
              value={runId}
              onChange={event => setRunId(event.target.value)}
            />
          </EuiFormRow>
        </EuiFlexItem>
      </EuiFlexGroup>
      <EuiSpacer size='s' />

      <EuiPanel paddingSize='s' hasShadow={false} hasBorder>
        <EuiText size='s'>
          <h4>Resource and usage</h4>
        </EuiText>
        {error ? (
          <EuiCallOut color='danger' size='s' title={error} />
        ) : loading ? (
          <EuiLoadingContent lines={4} />
        ) : usage ? (
          <>
            <Metric
              icon='compute'
              label='CPU'
              bar={usage.cpuPercent === null ? null : usage.cpuPercent}
              value={
                usage.cpuPercent === null
                  ? '—'
                  : `${Math.round(usage.cpuPercent)}%`
              }
            />
            <Metric
              icon='memory'
              label='RAM'
              bar={
                usage.ramMb === null || !peakRam
                  ? null
                  : Math.min(100, (usage.ramMb / peakRam) * 100)
              }
              value={
                usage.ramMb === null ? '—' : `${Math.round(usage.ramMb)} MB`
              }
            />
            <Metric
              icon='sortRight'
              label='Input tokens'
              value={number(usage.inputTokens)}
            />
            <Metric
              icon='sortLeft'
              label='Output tokens'
              value={number(usage.outputTokens)}
            />
            <Metric
              icon='database'
              label='Total cost'
              value={`$${usage.costUsd.toFixed(3)}`}
            />
            <Metric
              icon='clock'
              label='Execution time'
              value={formatDuration(usage.executionMs)}
            />
            <EuiText size='xs' color='subdued'>
              <p>
                {usage.records} recorded execution
                {usage.records === 1 ? '' : 's'}. CPU and RAM are averages; the
                RAM bar is relative to the peak.
              </p>
            </EuiText>
          </>
        ) : (
          <EuiEmptyPrompt
            iconType='visGauge'
            title={<h4>No executions recorded</h4>}
            body={
              <p>
                Metrics appear after this component runs. Nothing is estimated
                before that.
              </p>
            }
          />
        )}
      </EuiPanel>

      <EuiSpacer size='s' />
      <EuiPanel paddingSize='s' hasShadow={false} hasBorder>
        <EuiFlexGroup justifyContent='spaceBetween' responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiText size='s'>
              <h4>Decision log (latest)</h4>
            </EuiText>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiLink onClick={onViewAll}>View all</EuiLink>
          </EuiFlexItem>
        </EuiFlexGroup>
        {decisions.items && decisions.items.length ? (
          decisions.items
            .slice(0, 2)
            .map(item => (
              <DecisionItem
                key={`${item.runId}-${item.timestamp}`}
                item={item}
              />
            ))
        ) : (
          <EuiText size='s' color='subdued'>
            <p>
              {decisions.error ||
                (decisions.items ? 'No decisions recorded yet.' : 'Loading…')}
            </p>
          </EuiText>
        )}
      </EuiPanel>

      <EuiSpacer size='s' />
      <EuiPanel paddingSize='s' hasShadow={false} color='subdued'>
        <EuiText size='s'>
          <h4>Settings summary</h4>
        </EuiText>
        {component.deterministic ? (
          <EuiText size='s'>
            <p>
              {component.engine} · No model · {component.rules.length} rules
            </p>
          </EuiText>
        ) : (
          <EuiFlexGroup gutterSize='m' wrap responsive={false}>
            {[
              [
                'Model',
                modelInfo(effective.model)?.shortName ?? effective.model,
              ],
              ['Provider', 'Anthropic'],
              [
                'Temperature',
                effective.supportsTemperature
                  ? String(effective.temperature)
                  : 'n/a',
              ],
              ['Max tokens', String(effective.maxTokens)],
            ].map(([label, value]) => (
              <EuiFlexItem grow={false} key={label}>
                <EuiText size='xs' color='subdued'>
                  {label}
                </EuiText>
                <EuiText size='s'>
                  <strong>{value}</strong>
                </EuiText>
              </EuiFlexItem>
            ))}
          </EuiFlexGroup>
        )}
      </EuiPanel>
    </>
  );
};
