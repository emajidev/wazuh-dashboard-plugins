import { Flow } from '../../../../common/ai-agents';
import {
  addNode,
  canReach,
  clampZoom,
  commitMove,
  connect,
  createFlowState,
  fitViewport,
  flowsEqual,
  moveNodeTransient,
  redo,
  removeComponentNodes,
  removeEdge,
  removeNode,
  toWorld,
  undo,
  zoomAt,
} from './flow-state';

const empty: Flow = { nodes: [], edges: [] };

const withNodes = () => {
  let state = createFlowState(empty);
  state = addNode(state, 'a', 0, 0).state;
  state = addNode(state, 'b', 300, 0).state;
  state = addNode(state, 'c', 600, 0).state;
  return state;
};

describe('flow-state', () => {
  it('adds a node once per component', () => {
    const state = addNode(createFlowState(empty), 'a', 10.4, 20.6).state;
    expect(state.present.nodes).toEqual([
      { id: 'n-a', componentId: 'a', x: 10, y: 21 },
    ]);
    const duplicate = addNode(state, 'a', 0, 0);
    expect(duplicate.error).toMatch(/already in the flow/);
    expect(duplicate.state).toBe(state);
  });

  it('connects nodes and rejects self, duplicate and loop connections', () => {
    let state = withNodes();
    state = connect(state, 'n-a', 'n-b').state;
    state = connect(state, 'n-b', 'n-c').state;
    expect(state.present.edges).toHaveLength(2);
    expect(connect(state, 'n-a', 'n-a').error).toMatch(/itself/);
    expect(connect(state, 'n-a', 'n-b').error).toMatch(/already connected/);
    expect(connect(state, 'n-c', 'n-a').error).toMatch(/loop/);
    expect(connect(state, 'n-a', 'missing').error).toMatch(/in the flow/);
  });

  it('detects reachability', () => {
    const edges = [
      { id: '1', from: 'a', to: 'b' },
      { id: '2', from: 'b', to: 'c' },
    ];
    expect(canReach(edges, 'a', 'c')).toBe(true);
    expect(canReach(edges, 'c', 'a')).toBe(false);
  });

  it('removes a node together with its connections', () => {
    let state = withNodes();
    state = connect(state, 'n-a', 'n-b').state;
    state = connect(state, 'n-b', 'n-c').state;
    state = removeNode(state, 'n-b');
    expect(state.present.nodes.map(node => node.id)).toEqual(['n-a', 'n-c']);
    expect(state.present.edges).toEqual([]);
  });

  it('removes one connection and all the nodes of a component', () => {
    let state = withNodes();
    state = connect(state, 'n-a', 'n-b').state;
    const edgeId = state.present.edges[0].id;
    expect(removeEdge(state, edgeId).present.edges).toEqual([]);
    expect(removeEdge(state, 'nope')).toBe(state);
    const cleaned = removeComponentNodes(state, 'a');
    expect(cleaned.present.nodes.map(node => node.id)).toEqual(['n-b', 'n-c']);
    expect(cleaned.present.edges).toEqual([]);
    expect(removeComponentNodes(state, 'zzz')).toBe(state);
  });

  it('undoes and redoes, and a new action clears the redo stack', () => {
    let state = withNodes();
    state = connect(state, 'n-a', 'n-b').state;
    const undone = undo(state);
    expect(undone.present.edges).toEqual([]);
    expect(redo(undone).present.edges).toHaveLength(1);
    const branched = addNode(undone, 'd', 0, 100).state;
    expect(branched.future).toEqual([]);
    expect(redo(branched)).toBe(branched);
    expect(undo(createFlowState(empty)).present).toBe(empty);
  });

  it('records a whole drag as one undo step', () => {
    const state = withNodes();
    const before = state.present;
    let dragged = moveNodeTransient(state, 'n-a', 50, 60);
    dragged = moveNodeTransient(dragged, 'n-a', 120, 130);
    expect(dragged.past).toHaveLength(state.past.length);
    dragged = commitMove(dragged, before);
    expect(dragged.past).toHaveLength(state.past.length + 1);
    expect(undo(dragged).present).toEqual(before);
    // A click without movement adds no history.
    expect(commitMove(state, state.present)).toBe(state);
  });

  it('compares flows by content', () => {
    expect(flowsEqual(withNodes().present, withNodes().present)).toBe(true);
    expect(flowsEqual(withNodes().present, empty)).toBe(false);
  });

  it('clamps and anchors the zoom', () => {
    expect(clampZoom(5)).toBe(2);
    expect(clampZoom(0.01)).toBe(0.4);
    const start = { zoom: 1, panX: 0, panY: 0 };
    const zoomed = zoomAt(start, 2, 100, 100);
    expect(toWorld(zoomed, 100, 100)).toEqual({ x: 100, y: 100 });
  });

  it('fits every node inside the viewport', () => {
    const nodes = withNodes().present.nodes;
    const viewport = fitViewport(nodes, 600, 300);
    expect(viewport.zoom).toBeLessThanOrEqual(1);
    expect(viewport.zoom).toBeGreaterThanOrEqual(0.4);
    expect(fitViewport([], 600, 300)).toEqual({ zoom: 1, panX: 0, panY: 0 });
  });
});
