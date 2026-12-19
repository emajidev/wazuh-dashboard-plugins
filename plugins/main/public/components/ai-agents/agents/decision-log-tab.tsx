import React, { useEffect, useState } from 'react';
import {
  EuiBadge,
  EuiCallOut,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLoadingContent,
  EuiText,
} from '@elastic/eui';
import { DecisionRecord, DecisionStatus } from '../../../../common/ai-agents';
import { aiAgentsService, errorText } from '../services/ai-agents-service';

const STATUS_COLORS: Record<DecisionStatus, string> = {
  completed: 'success',
  blocked: 'warning',
  failed: 'danger',
  pending: 'default',
};

export const formatTimestamp = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : `${date.toLocaleString()}.${String(date.getMilliseconds()).padStart(
        3,
        '0',
      )}`;
};

export const formatDuration = (milliseconds: number): string => {
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`;
  const seconds = milliseconds / 1000;
  return seconds < 60
    ? `${seconds.toFixed(1)} s`
    : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
};

/** Fetches the recorded decisions of a component. */
export const useDecisions = (componentId: string) => {
  const [items, setItems] = useState<DecisionRecord[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setItems(null);
    setError('');
    aiAgentsService
      .getDecisions(componentId)
      .then(data => active && setItems(data.items))
      .catch(
        failure =>
          active &&
          setError(errorText(failure, 'Could not load the decisions.')),
      );
    return () => {
      active = false;
    };
  }, [componentId]);

  return { items, error };
};

export const DecisionItem = ({ item }: { item: DecisionRecord }) => (
  <div className='wzAiAgentsDecision'>
    <EuiFlexGroup
      justifyContent='spaceBetween'
      alignItems='center'
      gutterSize='s'
      responsive={false}
    >
      <EuiFlexItem grow={false}>
        <span className='wzAiAgentsDecision__meta'>
          {formatTimestamp(item.timestamp)}
        </span>
      </EuiFlexItem>
      <EuiFlexItem grow={false}>
        <EuiBadge color={STATUS_COLORS[item.status] || 'default'}>
          {item.status}
        </EuiBadge>
      </EuiFlexItem>
    </EuiFlexGroup>
    <EuiText size='s'>
      <p>
        <strong>{item.action}</strong>
      </p>
      <p>{item.summary}</p>
      {item.reason && (
        <p>
          <em>Reason:</em> {item.reason}
        </p>
      )}
    </EuiText>
    <div className='wzAiAgentsDecision__meta'>
      Run {item.runId} · {formatDuration(item.latencyMs)}
    </div>
    {item.tools.length > 0 && (
      <EuiFlexGroup gutterSize='xs' wrap responsive={false}>
        {item.tools.map(tool => (
          <EuiFlexItem grow={false} key={tool}>
            <EuiBadge color='hollow'>{tool}</EuiBadge>
          </EuiFlexItem>
        ))}
      </EuiFlexGroup>
    )}
  </div>
);

export const DecisionLogTab = ({ componentId }: { componentId: string }) => {
  const { items, error } = useDecisions(componentId);

  if (error) return <EuiCallOut color='danger' title={error} size='s' />;
  if (!items) return <EuiLoadingContent lines={4} />;

  return (
    <>
      <EuiText size='xs' color='subdued'>
        <p>
          Summaries of what the component decided and why. Internal model
          reasoning is never stored or shown.
        </p>
      </EuiText>
      {items.length ? (
        items.map(item => (
          <DecisionItem key={`${item.runId}-${item.timestamp}`} item={item} />
        ))
      ) : (
        <EuiEmptyPrompt
          iconType='clock'
          title={<h4>No decisions recorded</h4>}
          body={
            <p>
              Decisions appear here after this component runs in an execution.
            </p>
          }
        />
      )}
    </>
  );
};
