import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EuiBreadcrumbs,
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiConfirmModal,
  EuiFlexGroup,
  EuiFlexItem,
  EuiLoadingSpinner,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import {
  AgentComponent,
  DEFAULT_COMPONENTS,
  DEFAULT_FLOW,
  DEFAULT_HARNESS_CONFIG,
  Flow,
  HarnessConfig,
} from '../../../../common/ai-agents';
import { getToasts } from '../../../kibana-services';
import NavigationService from '../../../react-services/navigation-service';
import { aiAgentsService, errorText } from '../services/ai-agents-service';
import { ActivityFlyout } from './activity-flyout';
import { AddAgentModal } from './add-agent-modal';
import { ComponentsPanel } from './components-panel';
import { DetailsPanel, DetailsTab } from './details-panel';
import { FlowBuilder, Selection } from './flow-builder';
import { TraceFlyout } from './trace-flyout';
import {
  createFlowState,
  flowsEqual,
  FlowState,
  removeComponentNodes,
} from './flow-state';

const toast = (
  color: 'success' | 'danger' | 'warning',
  title: string,
  text?: string,
) => getToasts().add({ color, title, text, toastLifeTimeMs: 5000 });

export const AgentsPage = () => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [defaults, setDefaults] = useState<HarnessConfig>(
    DEFAULT_HARNESS_CONFIG,
  );
  const [components, setComponents] =
    useState<AgentComponent[]>(DEFAULT_COMPONENTS);
  const [flow, setFlow] = useState<FlowState>(createFlowState(DEFAULT_FLOW));
  const [savedFlow, setSavedFlow] = useState<Flow>(DEFAULT_FLOW);
  const [selection, setSelection] = useState<Selection>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailsTab>('settings');
  const [savingFlow, setSavingFlow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [activity, setActivity] = useState(false);
  const [trace, setTrace] = useState(false);
  const [deleting, setDeleting] = useState<AgentComponent | null>(null);

  useEffect(() => {
    Promise.all([
      aiAgentsService.getWorkspace(),
      // The defaults are only used to show effective values; do not block.
      aiAgentsService.getHarness().catch(() => null),
    ])
      .then(([workspace, harness]) => {
        setComponents(workspace.components);
        setFlow(createFlowState(workspace.flow));
        setSavedFlow(workspace.flow);
        if (harness) setDefaults(harness.config);
      })
      .catch(error =>
        setLoadError(errorText(error, 'Could not load the agents.')),
      )
      .finally(() => setLoading(false));
  }, []);

  const selectedComponent = useMemo(
    () => components.find(component => component.id === detailsId) ?? null,
    [components, detailsId],
  );
  const dirty = !flowsEqual(flow.present, savedFlow);

  const select = useCallback(
    (next: Selection) => {
      setSelection(next);
      if (next?.type === 'node') {
        const node = flow.present.nodes.find(item => item.id === next.id);
        if (node) setDetailsId(node.componentId);
      } else if (next?.type === 'component') {
        setDetailsId(next.id);
      }
    },
    [flow.present.nodes],
  );

  // Selecting from the list also highlights its node when it is in the flow.
  const selectFromList = (componentId: string) => {
    const node = flow.present.nodes.find(
      item => item.componentId === componentId,
    );
    select(
      node
        ? { type: 'node', id: node.id }
        : { type: 'component', id: componentId },
    );
  };

  const persistComponents = async (
    next: AgentComponent[],
    successTitle: string,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      const saved = await aiAgentsService.saveComponents(next);
      setComponents(saved.components);
      toast('success', successTitle);
      return true;
    } catch (error) {
      toast('danger', 'Could not save', errorText(error, 'Try again.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const applyChanges = (updated: AgentComponent) =>
    persistComponents(
      components.map(item => (item.id === updated.id ? updated : item)),
      `${updated.name} updated`,
    );

  const createAgent = async (created: AgentComponent) => {
    if (
      await persistComponents([...components, created], `${created.name} added`)
    ) {
      setAdding(false);
      select({ type: 'component', id: created.id });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    const inFlow = flow.present.nodes.some(
      node => node.componentId === target.id,
    );
    const ok = await persistComponents(
      components.filter(item => item.id !== target.id),
      `${target.name} deleted`,
    );
    if (!ok) return;
    setFlow(state => removeComponentNodes(state, target.id));
    if (detailsId === target.id) setDetailsId(null);
    setSelection(null);
    if (inFlow) {
      toast(
        'warning',
        'Save the flow to keep this change',
        'The component was also removed from the flow.',
      );
    }
  };

  const saveFlow = async () => {
    setSavingFlow(true);
    try {
      const saved = await aiAgentsService.saveFlow(flow.present);
      setSavedFlow(saved.flow);
      toast('success', 'Flow saved');
    } catch (error) {
      toast(
        'danger',
        'Could not save the flow',
        errorText(error, 'Try again.'),
      );
    } finally {
      setSavingFlow(false);
    }
  };

  const goHome = () => NavigationService.getInstance().navigate('/ai-agents');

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
        <EuiFlexGroup
          justifyContent='spaceBetween'
          alignItems='center'
          gutterSize='s'
          responsive={false}
        >
          <EuiFlexItem grow={false}>
            <EuiBreadcrumbs
              responsive={false}
              breadcrumbs={[
                { text: 'AI Agents', onClick: goHome },
                { text: 'Agents' },
              ]}
            />
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiFlexGroup gutterSize='s' responsive={false}>
              <EuiFlexItem grow={false}>
                <EuiButtonEmpty
                  size='s'
                  iconType='list'
                  onClick={() => setTrace(true)}
                >
                  Execution trace
                </EuiButtonEmpty>
              </EuiFlexItem>
              <EuiFlexItem grow={false}>
                <EuiButtonEmpty
                  size='s'
                  iconType='visBarVertical'
                  onClick={() => setActivity(true)}
                >
                  Report
                </EuiButtonEmpty>
              </EuiFlexItem>
            </EuiFlexGroup>
          </EuiFlexItem>
        </EuiFlexGroup>
        <EuiFlexGroup justifyContent='spaceBetween' alignItems='flexEnd'>
          <EuiFlexItem grow={false}>
            <EuiTitle size='l'>
              <h1>Agents</h1>
            </EuiTitle>
            <EuiText color='subdued' size='s'>
              <p>Manage agents and design execution flows.</p>
            </EuiText>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButton fill iconType='plus' onClick={() => setAdding(true)}>
              Add agent
            </EuiButton>
          </EuiFlexItem>
        </EuiFlexGroup>
      </div>

      {loadError && (
        <EuiCallOut
          color='danger'
          iconType='alert'
          title={loadError}
          style={{ marginBottom: 12 }}
        >
          <p>
            Showing the default components. Changes cannot be saved until this
            is fixed.
          </p>
        </EuiCallOut>
      )}

      <div className='wzAiAgentsLayout'>
        <ComponentsPanel
          components={components}
          defaults={defaults}
          selectedComponentId={detailsId}
          onSelect={selectFromList}
          onDelete={setDeleting}
        />
        <FlowBuilder
          components={components}
          defaults={defaults}
          flow={flow}
          setFlow={setFlow}
          selection={selection}
          onSelect={select}
          onNotify={message => toast('warning', message)}
          dirty={dirty}
          saving={savingFlow}
          onSave={saveFlow}
        />
        <DetailsPanel
          component={selectedComponent}
          components={components}
          defaults={defaults}
          tab={tab}
          onTabChange={setTab}
          busy={busy}
          onApply={applyChanges}
        />
      </div>

      {trace && (
        <TraceFlyout components={components} onClose={() => setTrace(false)} />
      )}
      {activity && (
        <ActivityFlyout
          components={components}
          onClose={() => setActivity(false)}
        />
      )}
      {adding && (
        <AddAgentModal
          components={components}
          defaults={defaults}
          busy={busy}
          onCancel={() => setAdding(false)}
          onCreate={createAgent}
        />
      )}
      {deleting && (
        <EuiConfirmModal
          title={`Delete ${deleting.name}?`}
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
          cancelButtonText='Cancel'
          confirmButtonText='Delete'
          buttonColor='danger'
        >
          <p>
            The component and its nodes in the flow will be removed. This cannot
            be undone.
          </p>
        </EuiConfirmModal>
      )}
    </div>
  );
};
