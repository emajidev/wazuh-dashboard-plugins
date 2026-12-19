import React from 'react';
import {
  EuiBadge,
  EuiEmptyPrompt,
  EuiFlexGroup,
  EuiFlexItem,
  EuiIcon,
  EuiTab,
  EuiTabs,
  EuiText,
} from '@elastic/eui';
import {
  AgentComponent,
  COMPONENT_TYPES,
  HarnessConfig,
} from '../../../../common/ai-agents';
import { TYPE_VISUALS } from './component-visuals';
import { DecisionLogTab } from './decision-log-tab';
import { SettingsTab } from './settings-tab';
import { UsageTab } from './usage-tab';

export type DetailsTab = 'settings' | 'usage' | 'decisions';

const TABS: { id: DetailsTab; name: string }[] = [
  { id: 'settings', name: 'Settings' },
  { id: 'usage', name: 'Usage' },
  { id: 'decisions', name: 'Decision log' },
];

interface Props {
  component: AgentComponent | null;
  components: AgentComponent[];
  defaults: HarnessConfig;
  tab: DetailsTab;
  onTabChange: (tab: DetailsTab) => void;
  busy: boolean;
  onApply: (component: AgentComponent) => void;
}

export const DetailsPanel = ({
  component,
  components,
  defaults,
  tab,
  onTabChange,
  busy,
  onApply,
}: Props) => (
  <div className='wzAiAgentsColumn'>
    <div className='wzAiAgentsColumn__header'>
      <EuiText>
        <h3>
          <EuiIcon type='package' size='l' color='primary' /> Component details
        </h3>
      </EuiText>
    </div>
    {component ? (
      <>
        <div className='wzAiAgentsColumn__header'>
          <EuiFlexGroup alignItems='center' gutterSize='s' responsive={false}>
            <EuiFlexItem grow={false}>
              <EuiIcon
                type={TYPE_VISUALS[component.type].icon}
                size='xl'
                color='primary'
              />
            </EuiFlexItem>
            <EuiFlexItem>
              <EuiText>
                <strong>{component.name}</strong>
              </EuiText>
              <div>
                <EuiBadge color={TYPE_VISUALS[component.type].color}>
                  {COMPONENT_TYPES[component.type].label}
                </EuiBadge>
              </div>
            </EuiFlexItem>
          </EuiFlexGroup>
        </div>
        <EuiTabs size='s' style={{ padding: '0 8px' }}>
          {TABS.map(item => (
            <EuiTab
              key={item.id}
              isSelected={tab === item.id}
              onClick={() => onTabChange(item.id)}
            >
              {item.name}
            </EuiTab>
          ))}
        </EuiTabs>
        <div className='wzAiAgentsColumn__body'>
          {tab === 'settings' && (
            <SettingsTab
              component={component}
              others={components.filter(other => other.id !== component.id)}
              defaults={defaults}
              busy={busy}
              onApply={onApply}
            />
          )}
          {tab === 'usage' && (
            <UsageTab
              component={component}
              defaults={defaults}
              onViewAll={() => onTabChange('decisions')}
            />
          )}
          {tab === 'decisions' && <DecisionLogTab componentId={component.id} />}
        </div>
      </>
    ) : (
      <div className='wzAiAgentsColumn__body'>
        <EuiEmptyPrompt
          iconType='package'
          title={<h4>Select a component</h4>}
          body={
            <p>
              Choose a node in the flow or a component in the list to see its
              settings, usage and decisions.
            </p>
          }
        />
      </div>
    )}
  </div>
);
