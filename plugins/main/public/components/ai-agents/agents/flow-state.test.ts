import { DEFAULT_FLOW, Flow, FlowNode } from '../../../../common/ai-agents';
import {
  addNode,
  canReach,
  clampZoom,
  commitMove,
  edgePath,
  edgePoints,
  NODE_HEIGHT,
  NODE_WIDTH,
  roundedPath,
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

  describe('edge routing', () => {
    const node = (id: string, x: number, y: number): FlowNode => ({
      id,
      componentId: id,
      x,
      y,
    });

    // Every route is made of horizontal and vertical runs; none may cut through
    // the interior of the two nodes it joins.
    const crossesNode = (points: { x: number; y: number }[], n: FlowNode) =>
      points.slice(1).some((p, i) => {
        const a = points[i];
        const minX = Math.min(a.x, p.x);
        const maxX = Math.max(a.x, p.x);
        const minY = Math.min(a.y, p.y);
        const maxY = Math.max(a.y, p.y);
        return (
          maxX > n.x &&
          minX < n.x + NODE_WIDTH &&
          maxY > n.y &&
          minY < n.y + NODE_HEIGHT
        );
      });

    const cases: [string, FlowNode, FlowNode][] = [
      ['same row', node('a', 0, 0), node('b', 400, 0)],
      ['forward and lower', node('a', 0, 0), node('b', 400, 200)],
      ['forward and higher', node('a', 0, 200), node('b', 400, 0)],
      ['narrow gap, same row', node('a', 40, 60), node('b', 340, 60)],
      ['narrow gap, lower', node('a', 40, 60), node('b', 340, 240)],
      ['behind and below', node('a', 700, 0), node('b', 300, 200)],
      ['behind and above', node('a', 700, 300), node('b', 300, 0)],
      ['directly below', node('a', 300, 0), node('b', 300, 200)],
      ['overlapping rows, behind', node('a', 700, 20), node('b', 300, 60)],
    ];

    it.each(cases)('does not cross the nodes it joins: %s', (_, a, b) => {
      const points = edgePoints(a, b);
      expect(crossesNode(points, a)).toBe(false);
      expect(crossesNode(points, b)).toBe(false);
      expect(points[0]).toEqual({
        x: a.x + NODE_WIDTH,
        y: a.y + NODE_HEIGHT / 2,
      });
      expect(points[points.length - 1]).toEqual({
        x: b.x,
        y: b.y + NODE_HEIGHT / 2,
      });
    });

    it('routes every connection of the default flow cleanly', () => {
      const byId = new Map(DEFAULT_FLOW.nodes.map(n => [n.id, n]));
      DEFAULT_FLOW.edges.forEach(edge => {
        const from = byId.get(edge.from) as FlowNode;
        const to = byId.get(edge.to) as FlowNode;
        const points = edgePoints(from, to);
        expect(crossesNode(points, from)).toBe(false);
        expect(crossesNode(points, to)).toBe(false);
      });
    });

    it('draws a straight line on the same row and puts the middle on the path', () => {
      const a = node('a', 0, 0);
      const b = node('b', 400, 0);
      expect(edgePoints(a, b)).toHaveLength(2);
      const { d, midX, midY } = edgePath(a, b);
      expect(d.startsWith('M ')).toBe(true);
      expect(midX).toBeGreaterThan(a.x + NODE_WIDTH);
      expect(midX).toBeLessThan(b.x);
      expect(midY).toBe(NODE_HEIGHT / 2);
    });

    it('turns inside a narrow gap instead of looping around the nodes', () => {
      const a = node('a', 40, 60);
      const b = node('b', 340, 240);
      const points = edgePoints(a, b);
      expect(points).toHaveLength(4);
      points.forEach(p => {
        expect(p.x).toBeGreaterThanOrEqual(a.x + NODE_WIDTH);
        expect(p.x).toBeLessThanOrEqual(b.x);
      });
    });

    it('rounds the corners without leaving the points', () => {
      const d = roundedPath([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ]);
      expect(d).toContain('Q 100 0');
      expect(d.endsWith('L 100 100')).toBe(true);
    });
  });
});
