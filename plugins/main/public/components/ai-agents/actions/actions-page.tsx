import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EuiBadge,
  EuiBreadcrumbs,
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiCodeBlock,
  EuiConfirmModal,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLoadingContent,
  EuiPanel,
  EuiSpacer,
  EuiTab,
  EuiTabs,
  EuiText,
  EuiTextArea,
  EuiTitle,
} from '@elastic/eui';
import { ActionRecord, ActionStatus } from '../../../../common/ai-agents';
import { getToasts } from '../../../kibana-services';
import NavigationService from '../../../react-services/navigation-service';
import { aiAgentsService, errorText } from '../services/ai-agents-service';
import { formatTimestamp } from '../agents/decision-log-tab';

type Filter = ActionStatus | 'all';

const FILTERS: { id: Filter; name: string }[] = [
  { id: 'pending', name: 'Pending' },
  { id: 'approved', name: 'Approved' },
  { id: 'rejected', name: 'Rejected' },
  { id: 'blocked', name: 'Blocked' },
  { id: 'dismissed', name: 'Dismissed' },
  { id: 'all', name: 'All' },
];

const STATUS_COLORS: Record<ActionStatus, string> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'default',
  blocked: 'danger',
  dismissed: 'hollow',
};

const RISK_COLORS = { low: 'success', medium: 'warning', high: 'danger' };

export const filterActions = (
  items: ActionRecord[],
  filter: Filter,
): ActionRecord[] =>
  filter === 'all' ? items : items.filter(item => item.status === filter);

const ActionCard = ({
  action,
  onDecide,
}: {
  action: ActionRecord;
  onDecide: (action: ActionRecord, decision: 'approve' | 'reject') => void;
}) => {
  const { proposal } = action;
  const cves = action.cves.slice(0, 5);
  return (
    <EuiPanel paddingSize='m' style={{ marginBottom: 12 }}>
      <EuiFlexGroup
        justifyContent='spaceBetween'
        alignItems='center'
        gutterSize='s'
        responsive={false}
      >
        <EuiFlexItem>
          <EuiText>
            <strong>
              {action.packageName} {action.packageVersion}
            </strong>
          </EuiText>
          <EuiText size='xs' color='subdued'>
            {action.agentName} ({action.agentId}) · {action.os} ·{' '}
            {formatTimestamp(action.createdAt)}
          </EuiText>
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiFlexGroup gutterSize='xs' responsive={false}>
            <EuiFlexItem grow={false}>
              <EuiBadge
                color={action.severity === 'Critical' ? 'danger' : 'warning'}
              >
                {action.severity}
              </EuiBadge>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiBadge color={STATUS_COLORS[action.status]}>
                {action.status}
              </EuiBadge>
            </EuiFlexItem>
          </EuiFlexGroup>
        </EuiFlexItem>
      </EuiFlexGroup>
      <EuiSpacer size='s' />
      <EuiFlexGroup gutterSize='xs' wrap responsive={false}>
        {cves.map(cve => (
          <EuiFlexItem grow={false} key={cve.id}>
            <EuiBadge color='hollow'>
              {cve.id}
              {cve.score != null ? ` · ${cve.score}` : ''}
            </EuiBadge>
          </EuiFlexItem>
        ))}
        {action.cves.length > cves.length && (
          <EuiFlexItem grow={false}>
            <EuiBadge color='hollow'>
              +{action.cves.length - cves.length} more
            </EuiBadge>
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
      {proposal ? (
        <>
          <EuiSpacer size='s' />
          <EuiText size='s'>
            <p>
              <strong>{proposal.title}</strong>{' '}
              <EuiBadge color={RISK_COLORS[proposal.risk] || 'default'}>
                {proposal.risk} risk
              </EuiBadge>
            </p>
            <p>{proposal.description}</p>
          </EuiText>
          <EuiCodeBlock language='bash' paddingSize='s' isCopyable>
            {proposal.steps.join('\n')}
          </EuiCodeBlock>
          <EuiSpacer size='xs' />
          <EuiText size='xs'>
            <strong>Rollback:</strong> {proposal.rollback}
          </EuiText>
        </>
      ) : null}
      {action.reason && (
        <EuiText size='xs' color='subdued'>
          <p>{action.reason}</p>
        </EuiText>
      )}
      {action.decidedAt && (
        <EuiText size='xs' color='subdued'>
          <p>
            {action.status} by {action.decidedBy} on{' '}
            {formatTimestamp(action.decidedAt)}
            {action.decisionNote ? `: ${action.decisionNote}` : ''}
          </p>
        </EuiText>
      )}
      {action.status === 'pending' && (
        <>
          <EuiSpacer size='s' />
          <EuiFlexGroup gutterSize='s' responsive={false}>
            <EuiFlexItem grow={false}>
              <EuiButton
                fill
                size='s'
                iconType='check'
                onClick={() => onDecide(action, 'approve')}
              >
                Approve
              </EuiButton>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiButtonEmpty
                size='s'
                color='danger'
                iconType='cross'
                onClick={() => onDecide(action, 'reject')}
              >
                Reject
              </EuiButtonEmpty>
            </EuiFlexItem>
          </EuiFlexGroup>
        </>
      )}
    </EuiPanel>
  );
};

export const ActionsPage = () => {
  const [items, setItems] = useState<ActionRecord[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('pending');
  const [deciding, setDeciding] = useState<{
    action: ActionRecord;
    decision: 'approve' | 'reject';
  } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError('');
    aiAgentsService
      .getActions()
      .then(data => {
        setItems(data.items);
        setCounts(data.counts);
      })
      .catch(failure =>
        setError(errorText(failure, 'Could not load the actions.')),
      );
  }, []);

  useEffect(load, [load]);

  const visible = useMemo(
    () => filterActions(items ?? [], filter),
    [items, filter],
  );

  const confirm = async () => {
    if (!deciding) return;
    setBusy(true);
    try {
      await aiAgentsService.decideAction(
        deciding.action.actionId,
        deciding.decision,
        note,
      );
      getToasts().add({
        color: 'success',
        title: `Action ${
          deciding.decision === 'approve' ? 'approved' : 'rejected'
        }`,
        toastLifeTimeMs: 5000,
      });
      setDeciding(null);
      setNote('');
      load();
    } catch (failure) {
      getToasts().add({
        color: 'danger',
        title: 'Could not record the decision',
        text: errorText(failure, 'Try again.'),
        toastLifeTimeMs: 7000,
      });
      load();
    } finally {
      setBusy(false);
    }
  };

  const total = (items ?? []).length;

  return (
    <div className='wzAiAgentsPage'>
      <div className='wzAiAgentsHeader'>
        <EuiBreadcrumbs
          responsive={false}
          breadcrumbs={[
            {
              text: 'AI Agents',
              onClick: () =>
                NavigationService.getInstance().navigate('/ai-agents'),
            },
            { text: 'Actions' },
          ]}
        />
        <EuiTitle size='l'>
          <h1>Actions</h1>
        </EuiTitle>
        <EuiText color='subdued' size='s'>
          <p>
            Vulnerability remediations proposed by the agents. Approving one
            records your authorization; the steps are not run automatically, so
            apply them on the host yourself.
          </p>
        </EuiText>
      </div>
      <EuiTabs>
        {FILTERS.map(item => (
          <EuiTab
            key={item.id}
            isSelected={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.name} ({item.id === 'all' ? total : counts[item.id] || 0})
          </EuiTab>
        ))}
      </EuiTabs>
      <EuiSpacer size='m' />
      {error && <EuiCallOut color='danger' title={error} size='s' />}
      {!error && !items && <EuiLoadingContent lines={6} />}
      {items && !visible.length && (
        <EuiEmptyPrompt
          iconType='checkInCircleFilled'
          title={<h4>No {filter === 'all' ? '' : filter} actions</h4>}
          body={
            <p>
              {total
                ? 'There is nothing in this state.'
                : 'The agents have not proposed any remediation yet.'}
            </p>
          }
        />
      )}
      {visible.map(action => (
        <ActionCard
          key={action.actionId}
          action={action}
          onDecide={(target, decision) => {
            setNote('');
            setDeciding({ action: target, decision });
          }}
        />
      ))}
      {deciding && (
        <EuiConfirmModal
          title={`${
            deciding.decision === 'approve' ? 'Approve' : 'Reject'
          } this remediation?`}
          onCancel={() => setDeciding(null)}
          onConfirm={confirm}
          cancelButtonText='Cancel'
          confirmButtonText={
            deciding.decision === 'approve' ? 'Approve' : 'Reject'
          }
          buttonColor={deciding.decision === 'approve' ? 'primary' : 'danger'}
          isLoading={busy}
        >
          <EuiText size='s'>
            <p>
              {deciding.action.packageName} {deciding.action.packageVersion} on{' '}
              {deciding.action.agentName}.{' '}
              {deciding.decision === 'approve'
                ? 'This records your authorization. Nothing is run for you.'
                : 'The agent will not propose it again.'}
            </p>
          </EuiText>
          <EuiSpacer size='s' />
          <EuiTextArea
            fullWidth
            rows={2}
            maxLength={500}
            placeholder='Note (optional)'
            value={note}
            onChange={event => setNote(event.target.value)}
          />
        </EuiConfirmModal>
      )}
    </div>
  );
};
