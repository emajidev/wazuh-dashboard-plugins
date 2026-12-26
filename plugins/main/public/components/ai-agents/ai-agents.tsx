import React from 'react';
import { Route, Switch } from 'react-router-dom';
import {
  EuiCard,
  EuiFlexGroup,
  EuiFlexItem,
  EuiIcon,
  EuiLink,
  EuiText,
  EuiTitle,
} from '@elastic/eui';
import NavigationService from '../../react-services/navigation-service';
import { ActionsPage } from './actions/actions-page';
import { AgentsPage } from './agents/agents-page';
import { Configuration } from './configuration';
import './ai-agents.scss';

const SECTIONS = [
  {
    path: '/ai-agents/configuration',
    icon: 'gear',
    title: 'Configuration',
    description:
      'Configure the AI provider, default models, system limits and safety settings.',
    link: 'Open configuration',
  },
  {
    path: '/ai-agents/agents',
    icon: 'compute',
    title: 'Agents',
    description:
      'Create agents, configure components and build execution workflows.',
    link: 'Open agents',
  },
  {
    path: '/ai-agents/actions',
    icon: 'checkInCircleFilled',
    title: 'Actions',
    description:
      'Review the vulnerability remediations the agents propose and approve or reject each one.',
    link: 'Open actions',
  },
];

const AiAgentsHome = () => {
  const navigation = NavigationService.getInstance();
  return (
    <div className='wzAiAgentsPage'>
      <div className='wzAiAgentsHeader'>
        <EuiTitle size='l'>
          <h1>AI Agents · Harness</h1>
        </EuiTitle>
        <EuiText color='subdued' size='s'>
          <p>
            Shared settings, agents and flows for the AI agents that help
            mitigate attacks and fix vulnerabilities. Agents only propose
            actions; a person approves each one.
          </p>
        </EuiText>
      </div>
      <EuiFlexGroup gutterSize='l' className='wzAiAgentsCards'>
        {SECTIONS.map(section => (
          <EuiFlexItem key={section.path}>
            <EuiCard
              className='wzAiAgentsCard'
              icon={<EuiIcon type={section.icon} size='xxl' color='primary' />}
              title={section.title}
              description={section.description}
              onClick={() => navigation.navigate(section.path)}
              footer={
                <EuiLink onClick={() => navigation.navigate(section.path)}>
                  {section.link} →
                </EuiLink>
              }
            />
          </EuiFlexItem>
        ))}
      </EuiFlexGroup>
    </div>
  );
};

export const AiAgents = () => (
  <Switch>
    <Route path='/ai-agents/agents'>
      <AgentsPage />
    </Route>
    <Route path='/ai-agents/actions'>
      <ActionsPage />
    </Route>
    <Route path='/ai-agents/configuration'>
      <Configuration />
    </Route>
    <Route>
      <AiAgentsHome />
    </Route>
  </Switch>
);
