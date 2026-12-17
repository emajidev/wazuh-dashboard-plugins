import React from 'react';
import {
  EuiPage,
  EuiPageBody,
  EuiPageContent,
  EuiEmptyPrompt,
  EuiTitle,
  EuiText,
} from '@elastic/eui';

export const AiAgents = () => (
  <EuiPage>
    <EuiPageBody>
      <EuiPageContent verticalPosition='center' horizontalPosition='center'>
        <EuiEmptyPrompt
          iconType='compute'
          title={
            <EuiTitle size='m'>
              <h2>AI Agents</h2>
            </EuiTitle>
          }
          body={
            <EuiText>
              <p>
                Configure the harness and the AI agents orchestrated by
                function. Agents will propose mitigations and vulnerability
                fixes for human approval.
              </p>
            </EuiText>
          }
        />
      </EuiPageContent>
    </EuiPageBody>
  </EuiPage>
);
