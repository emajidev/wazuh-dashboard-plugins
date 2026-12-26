import { groupRuns } from './trace-flyout';

const step = (runId: string, timestamp: string, componentId: string) => ({
  componentId,
  runId,
  timestamp,
  action: 'a',
  summary: 's',
  reason: '',
  status: 'completed' as const,
  latencyMs: 1,
  tools: [],
});

describe('groupRuns', () => {
  it('orders runs newest first and steps oldest first', () => {
    const runs = groupRuns([
      step('r1', '2026-01-01T10:00:02Z', 'b'),
      step('r2', '2026-01-02T10:00:00Z', 'a'),
      step('r1', '2026-01-01T10:00:01Z', 'a'),
    ]);
    expect(runs.map(run => run.runId)).toEqual(['r2', 'r1']);
    expect(runs[1].steps.map(item => item.componentId)).toEqual(['a', 'b']);
  });

  it('returns no runs without decisions', () => {
    expect(groupRuns([])).toEqual([]);
  });
});
