import React, { useCallback, useEffect, useState } from 'react';
import {
  EuiBadge,
  EuiBasicTable,
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiFlexGroup,
  EuiFlexItem,
  EuiFlyout,
  EuiFlyoutBody,
  EuiFlyoutHeader,
  EuiLoadingContent,
  EuiSelect,
  EuiTitle,
} from '@elastic/eui';
import { AgentComponent, USAGE_PERIODS } from '../../../../common/ai-agents';
import {
  ActivityResponse,
  aiAgentsService,
  ComponentActivity,
  errorText,
} from '../services/ai-agents-service';
import { formatTimestamp } from './decision-log-tab';

/** A component that recorded something in this window counts as running. */
const LIVE_WINDOW_MS = 15 * 60 * 1000;

const isLive = (activity?: ComponentActivity): boolean =>
  Boolean(
    activity?.lastActivity &&
    Date.now() - new Date(activity.lastActivity).getTime() < LIVE_WINDOW_MS,
  );

const cell = (value: unknown): string =>
  String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\s+/g, ' ')
    .trim();

export const buildReport = (
  data: ActivityResponse,
  components: AgentComponent[],
): string => {
  const byId = new Map(data.items.map(item => [item.componentId, item]));
  const lines = [
    '# AI agents execution report',
    '',
    `Generated: ${formatTimestamp(data.generatedAt)}`,
    `Period: ${data.period}`,
    '',
    '| Component | Type | State | Runs | Completed | Blocked | Failed | Last activity | Tokens in/out | Cost (USD) |',
    '|---|---|---|---|---|---|---|---|---|---|',
  ];
  const never: string[] = [];
  for (const component of components) {
    const item = byId.get(component.id);
    if (!item) {
      never.push(component.name);
      continue;
    }
    lines.push(
      `| ${cell(component.name)} | ${component.type} | ${
        isLive(item) ? 'active' : 'idle'
      } | ${item.runs} | ${item.statuses.completed || 0} | ${
        item.statuses.blocked || 0
      } | ${item.statuses.failed || 0} | ${
        item.lastActivity ? formatTimestamp(item.lastActivity) : '-'
      } | ${item.inputTokens}/${item.outputTokens} | ${item.costUsd.toFixed(
        4,
      )} |`,
    );
  }
  lines.push('', '## Never ran in this period', '');
  lines.push(
    never.length ? never.map(name => `- ${name}`).join('\n') : '- None',
  );
  lines.push('', '## Latest decisions', '');
  for (const component of components) {
    const item = byId.get(component.id);
    if (!item?.recent.length) continue;
    lines.push(`### ${component.name}`, '');
    for (const decision of item.recent) {
      lines.push(
        `- ${formatTimestamp(String(decision.timestamp))} [${
          decision.status
        }] **${cell(decision.action)}**: ${cell(decision.summary)}${
          decision.reason ? ` (reason: ${cell(decision.reason)})` : ''
        }`,
      );
    }
    lines.push('');
  }
  return lines.join('\n');
};

const download = (content: string, name: string) => {
  const url = URL.createObjectURL(
    new Blob([content], { type: 'text/markdown;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
};

interface Props {
  components: AgentComponent[];
  onClose: () => void;
}

export const ActivityFlyout = ({ components, onClose }: Props) => {
  const [period, setPeriod] = useState('24h');
  const [data, setData] = useState<ActivityResponse | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    aiAgentsService
      .getActivity(period)
      .then(setData)
      .catch(failure =>
        setError(errorText(failure, 'Could not load the activity.')),
      );
  }, [period]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const byId = new Map(
    (data?.items ?? []).map(item => [item.componentId, item]),
  );
  const rows = components.map(component => ({
    component,
    activity: byId.get(component.id),
  }));
  const anyLive = rows.some(row => isLive(row.activity));

  const columns: any[] = [
    {
      name: 'Component',
      render: ({ component }) => component.name,
    },
    {
      name: 'State',
      render: ({ activity }) =>
        !activity ? (
          <EuiBadge color='default'>Never ran</EuiBadge>
        ) : isLive(activity) ? (
          <EuiBadge color='success'>Active</EuiBadge>
        ) : (
          <EuiBadge color='hollow'>Idle</EuiBadge>
        ),
    },
    { name: 'Runs', render: ({ activity }) => activity?.runs ?? 0 },
    {
      name: 'Failed / blocked',
      render: ({ activity }) =>
        `${activity?.statuses.failed || 0} / ${activity?.statuses.blocked || 0}`,
    },
    {
      name: 'Last activity',
      render: ({ activity }) =>
        activity?.lastActivity ? formatTimestamp(activity.lastActivity) : '-',
    },
  ];

  return (
    <EuiFlyout onClose={onClose} size='m' ownFocus aria-label='Agents activity'>
      <EuiFlyoutHeader hasBorder>
        <EuiTitle size='m'>
          <h2>Agents activity</h2>
        </EuiTitle>
      </EuiFlyoutHeader>
      <EuiFlyoutBody>
        <EuiFlexGroup gutterSize='s' alignItems='center' responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiSelect
              compressed
              aria-label='Period'
              value={period}
              options={USAGE_PERIODS.map(({ value, text }) => ({
                value,
                text,
              }))}
              onChange={event => setPeriod(event.target.value)}
            />
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButtonEmpty size='s' iconType='refresh' onClick={load}>
              Refresh
            </EuiButtonEmpty>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButton
              size='s'
              iconType='download'
              isDisabled={!data}
              onClick={() =>
                data &&
                download(
                  buildReport(data, components),
                  `ai-agents-report-${new Date()
                    .toISOString()
                    .slice(0, 19)
                    .replace(/[:T]/g, '-')}.md`,
                )
              }
            >
              Download report
            </EuiButton>
          </EuiFlexItem>
        </EuiFlexGroup>
        <div style={{ marginTop: 12 }}>
          {error && <EuiCallOut color='danger' size='s' title={error} />}
          {!error && !data && <EuiLoadingContent lines={5} />}
          {data && (
            <>
              <EuiCallOut
                size='s'
                color={anyLive ? 'success' : 'warning'}
                iconType={anyLive ? 'check' : 'alert'}
                title={
                  anyLive
                    ? 'The agents recorded activity in the last 15 minutes.'
                    : data.items.length
                      ? 'No activity in the last 15 minutes.'
                      : 'Nothing recorded in this period. The agent runtime has not written any run, so it is not executing or is not connected to this index.'
                }
              />
              <EuiBasicTable
                style={{ marginTop: 12 }}
                items={rows}
                columns={columns}
                rowProps={() => ({})}
              />
            </>
          )}
        </div>
      </EuiFlyoutBody>
    </EuiFlyout>
  );
};
