import { ActionRecord } from '../../../../common/ai-agents';
import { filterActions } from './actions-page';

const action = (status: ActionRecord['status']) =>
  ({ actionId: `action-${status}`, status } as ActionRecord);

describe('filterActions', () => {
  const items = [action('pending'), action('approved'), action('pending')];

  it('keeps only the requested status', () => {
    expect(filterActions(items, 'pending')).toHaveLength(2);
    expect(filterActions(items, 'rejected')).toHaveLength(0);
  });

  it('returns everything for all', () => {
    expect(filterActions(items, 'all')).toHaveLength(3);
  });
});
