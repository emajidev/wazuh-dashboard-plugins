import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EuiAccordion,
  EuiBadge,
  EuiButtonEmpty,
  EuiCallOut,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFlyout,
  EuiFlyoutBody,
  EuiFlyoutHeader,
  EuiLoadingContent,
  EuiSpacer,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import { AgentComponent, DecisionRecord } from '../../../../common/ai-agents';
import { aiAgentsService, errorText } from '../services/ai-agents-service';
import { DecisionItem, formatTimestamp } from './decision-log-tab';

type TraceItem = DecisionRecord & { componentId: string };

interface Run {
  runId: string;
  start: string;
  steps: TraceItem[];
}

/** Groups decisions by run, oldest step first inside each run, newest run first. */
export const groupRuns = (items: TraceItem[]): Run[] => {
  const runs = new Map<string, TraceItem[]>();
  for (const item of items) {
    runs.set(item.runId, [...(runs.get(item.runId) ?? []), item]);
  }
  return [...runs.entries()]
    .map(([runId, steps]) => {
      const ordered = [...steps].sort((a, b) =>
        a.timestamp.localeCompare(b.timestamp),
      );
      return { runId, start: ordered[0].timestamp, steps: ordered };
    })
    .sort((a, b) => b.start.localeCompare(a.start));
};

interface Props {
  components: AgentComponent[];
  onClose: () => void;
}

export const TraceFlyout = ({ components, onClose }: Props) => {
  const [items, setItems] = useState<TraceItem[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    aiAgentsService
      .getTrace()
      .then(data => setItems(data.items))
      .catch(failure =>
        setError(errorText(failure, 'Could not load the trace.')),
      );
  }, []);

  useEffect(load, [load]);

  const names = useMemo(
    () => new Map(components.map(item => [item.id, item.name])),
    [components],
  );
  const runs = useMemo(() => groupRuns(items ?? []), [items]);

  return (
    <EuiFlyout onClose={onClose} size='m' ownFocus aria-label='Execution trace'>
      <EuiFlyoutHeader hasBorder>
        <EuiTitle size='m'>
          <h2>Execution trace</h2>
        </EuiTitle>
        <EuiText size='xs' color='subdued'>
          <p>
            Steps each run took, in order: what every component decided and why.
            Internal model reasoning is never stored.
          </p>
        </EuiText>
      </EuiFlyoutHeader>
      <EuiFlyoutBody>
        <EuiButtonEmpty size='s' iconType='refresh' onClick={load}>
          Refresh
        </EuiButtonEmpty>
        <EuiSpacer size='s' />
        {error && <EuiCallOut color='danger' size='s' title={error} />}
        {!error && !items && <EuiLoadingContent lines={5} />}
        {items && !runs.length && (
          <EuiEmptyPrompt
            iconType='clock'
            title={<h4>No runs recorded</h4>}
            body={
              <p>
                The agent runtime has not written any decision, so nothing has
                run or it is not connected to this index.
              </p>
            }
          />
        )}
        {runs.map(run => {
          const failed = run.steps.filter(s => s.status === 'failed').length;
          const blocked = run.steps.filter(s => s.status === 'blocked').length;
          return (
            <EuiAccordion
              key={run.runId}
              id={`trace-${run.runId}`}
              paddingSize='s'
              buttonContent={
                <EuiFlexGroup
                  gutterSize='s'
                  alignItems='center'
                  responsive={false}
                >
                  <EuiFlexItem grow={false}>
                    <strong>{formatTimestamp(run.start)}</strong>
                  </EuiFlexItem>
                  <EuiFlexItem grow={false}>
                    <EuiBadge color='hollow'>{run.steps.length} steps</EuiBadge>
                  </EuiFlexItem>
                  {failed > 0 && (
                    <EuiFlexItem grow={false}>
                      <EuiBadge color='danger'>{failed} failed</EuiBadge>
                    </EuiFlexItem>
                  )}
                  {blocked > 0 && (
                    <EuiFlexItem grow={false}>
                      <EuiBadge color='warning'>{blocked} blocked</EuiBadge>
                    </EuiFlexItem>
                  )}
                </EuiFlexGroup>
              }
            >
              {run.steps.map((step, index) => (
                <div key={`${step.componentId}-${step.timestamp}`}>
                  <EuiText size='xs'>
                    <strong>
                      {index + 1}.{' '}
                      {names.get(step.componentId) ?? step.componentId}
                    </strong>
                  </EuiText>
                  <DecisionItem item={step} />
                </div>
              ))}
            </EuiAccordion>
          );
        })}
      </EuiFlyoutBody>
    </EuiFlyout>
  );
};
