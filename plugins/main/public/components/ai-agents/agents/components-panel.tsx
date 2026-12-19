import React, { useState } from 'react';
import {
  EuiAccordion,
  EuiButtonIcon,
  EuiContextMenuItem,
  EuiContextMenuPanel,
  EuiIcon,
  EuiPopover,
  EuiText,
} from '@elastic/eui';
import {
  AgentComponent,
  COMPONENT_TYPES,
  COMPONENT_TYPE_ORDER,
  HarnessConfig,
} from '../../../../common/ai-agents';
import { modelLabel, TYPE_VISUALS } from './component-visuals';

export const DRAG_MIME = 'application/x-wz-ai-component';

interface Props {
  components: AgentComponent[];
  defaults: HarnessConfig;
  selectedComponentId: string | null;
  onSelect: (componentId: string) => void;
  onDelete: (component: AgentComponent) => void;
}

const ComponentItem = ({
  component,
  defaults,
  selected,
  onSelect,
  onDelete,
}: {
  component: AgentComponent;
  defaults: HarnessConfig;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const visual = TYPE_VISUALS[component.type];
  const model = modelLabel(component, defaults);

  return (
    <div
      className={`wzAiAgentsItem ${selected ? 'wzAiAgentsItem--selected' : ''} ${
        component.enabled ? '' : 'wzAiAgentsItem--disabled'
      }`}
      draggable
      role='button'
      tabIndex={0}
      aria-label={`${component.name}, ${COMPONENT_TYPES[component.type].label}. Drag it onto the flow.`}
      onDragStart={event => {
        event.dataTransfer.setData(DRAG_MIME, component.id);
        event.dataTransfer.effectAllowed = 'copy';
      }}
      onClick={onSelect}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <EuiIcon type={visual.icon} size='l' color='primary' />
      <div className='wzAiAgentsItem__text'>
        <div className='wzAiAgentsItem__name'>{component.name}</div>
        <div className='wzAiAgentsItem__model'>
          <EuiIcon type='gear' size='s' />
          <span>
            {component.deterministic
              ? `${component.engine} · ${model}`
              : model}
          </span>
        </div>
      </div>
      <EuiPopover
        button={
          <EuiButtonIcon
            iconType='boxesVertical'
            aria-label={`Actions for ${component.name}`}
            onClick={event => {
              event.stopPropagation();
              setMenuOpen(open => !open);
            }}
          />
        }
        isOpen={menuOpen}
        closePopover={() => setMenuOpen(false)}
        panelPaddingSize='none'
        anchorPosition='downRight'
      >
        <EuiContextMenuPanel
          items={[
            <EuiContextMenuItem
              key='details'
              icon='inspect'
              onClick={() => {
                setMenuOpen(false);
                onSelect();
              }}
            >
              View details
            </EuiContextMenuItem>,
            <EuiContextMenuItem
              key='delete'
              icon='trash'
              onClick={() => {
                setMenuOpen(false);
                onDelete();
              }}
            >
              Delete component
            </EuiContextMenuItem>,
          ]}
        />
      </EuiPopover>
    </div>
  );
};

export const ComponentsPanel = ({
  components,
  defaults,
  selectedComponentId,
  onSelect,
  onDelete,
}: Props) => (
  <div className='wzAiAgentsColumn'>
    <div className='wzAiAgentsColumn__header wzAiAgentsColumn__header--tinted'>
      <EuiText>
        <h3>
          <EuiIcon type='package' size='l' color='primary' /> Components
        </h3>
      </EuiText>
    </div>
    <div className='wzAiAgentsColumn__body'>
      {COMPONENT_TYPE_ORDER.map(type => {
        const items = components.filter(component => component.type === type);
        return (
          <EuiAccordion
            key={type}
            id={`wz-ai-group-${type}`}
            className='wzAiAgentsGroup'
            buttonContent={`${COMPONENT_TYPES[type].plural} (${items.length})`}
            initialIsOpen
            paddingSize='xs'
          >
            {items.length ? (
              items.map(component => (
                <ComponentItem
                  key={component.id}
                  component={component}
                  defaults={defaults}
                  selected={selectedComponentId === component.id}
                  onSelect={() => onSelect(component.id)}
                  onDelete={() => onDelete(component)}
                />
              ))
            ) : (
              <EuiText size='s' color='subdued'>
                <p>No {COMPONENT_TYPES[type].plural.toLowerCase()} yet.</p>
              </EuiText>
            )}
          </EuiAccordion>
        );
      })}
    </div>
  </div>
);
