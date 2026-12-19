/*
 * Pure state logic of the flow builder (no React): nodes, edges, undo/redo,
 * connection rules and viewport maths. Kept separate so it can be unit tested.
 */
import {
  Flow,
  FlowEdge,
  FlowNode,
  MAX_FLOW_EDGES,
  MAX_FLOW_NODES,
} from '../../../../common/ai-agents';

export const NODE_WIDTH = 264;
export const NODE_HEIGHT = 96;
export const MIN_ZOOM = 0.4;
export const MAX_ZOOM = 2;
export const ZOOM_STEP = 0.1;
const MAX_HISTORY = 100;

export interface FlowState {
  present: Flow;
  past: Flow[];
  future: Flow[];
}

export interface Viewport {
  zoom: number;
  panX: number;
  panY: number;
}

export interface ActionResult {
  state: FlowState;
  /** Set when the action was rejected; the state is then unchanged. */
  error?: string;
}

export const createFlowState = (flow: Flow): FlowState => ({
  present: flow,
  past: [],
  future: [],
});

const pushHistory = (state: FlowState, next: Flow): FlowState => ({
  present: next,
  past: [...state.past, state.present].slice(-MAX_HISTORY),
  future: [],
});

export const flowsEqual = (a: Flow, b: Flow): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const uniqueId = (prefix: string, taken: Set<string>): string => {
  let id = prefix;
  let counter = 2;
  while (taken.has(id)) id = `${prefix}-${counter++}`;
  return id;
};

export const addNode = (
  state: FlowState,
  componentId: string,
  x: number,
  y: number,
): ActionResult => {
  if (state.present.nodes.some(node => node.componentId === componentId)) {
    return { state, error: 'This component is already in the flow.' };
  }
  if (state.present.nodes.length >= MAX_FLOW_NODES) {
    return { state, error: `A flow can have up to ${MAX_FLOW_NODES} nodes.` };
  }
  const id = uniqueId(
    `n-${componentId}`,
    new Set(state.present.nodes.map(node => node.id)),
  );
  const node: FlowNode = {
    id,
    componentId,
    x: Math.round(x),
    y: Math.round(y),
  };
  return {
    state: pushHistory(state, {
      ...state.present,
      nodes: [...state.present.nodes, node],
    }),
  };
};

/** Moves a node while dragging. It does not create an undo step. */
export const moveNodeTransient = (
  state: FlowState,
  nodeId: string,
  x: number,
  y: number,
): FlowState => ({
  ...state,
  present: {
    ...state.present,
    nodes: state.present.nodes.map(node =>
      node.id === nodeId
        ? { ...node, x: Math.round(x), y: Math.round(y) }
        : node,
    ),
  },
});

/** Ends a drag: stores the flow before the drag as one undo step. */
export const commitMove = (state: FlowState, before: Flow): FlowState =>
  flowsEqual(before, state.present)
    ? state
    : {
        present: state.present,
        past: [...state.past, before].slice(-MAX_HISTORY),
        future: [],
      };

/** True when following the edges from `start` reaches `target`. */
export const canReach = (
  edges: FlowEdge[],
  start: string,
  target: string,
): boolean => {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const current = stack.pop() as string;
    if (current === target) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    edges.forEach(edge => edge.from === current && stack.push(edge.to));
  }
  return false;
};

export const connect = (
  state: FlowState,
  from: string,
  to: string,
): ActionResult => {
  const { nodes, edges } = state.present;
  if (from === to) {
    return { state, error: 'A node cannot be connected to itself.' };
  }
  if (
    !nodes.some(node => node.id === from) ||
    !nodes.some(node => node.id === to)
  ) {
    return { state, error: 'Both nodes must be in the flow.' };
  }
  if (edges.some(edge => edge.from === from && edge.to === to)) {
    return { state, error: 'These nodes are already connected.' };
  }
  if (canReach(edges, to, from)) {
    return { state, error: 'This connection would create a loop.' };
  }
  if (edges.length >= MAX_FLOW_EDGES) {
    return {
      state,
      error: `A flow can have up to ${MAX_FLOW_EDGES} connections.`,
    };
  }
  const id = uniqueId(`e-${from}-${to}`, new Set(edges.map(edge => edge.id)));
  return {
    state: pushHistory(state, {
      ...state.present,
      edges: [...edges, { id, from, to }],
    }),
  };
};

export const removeEdge = (state: FlowState, edgeId: string): FlowState =>
  state.present.edges.some(edge => edge.id === edgeId)
    ? pushHistory(state, {
        ...state.present,
        edges: state.present.edges.filter(edge => edge.id !== edgeId),
      })
    : state;

export const removeNode = (state: FlowState, nodeId: string): FlowState =>
  state.present.nodes.some(node => node.id === nodeId)
    ? pushHistory(state, {
        nodes: state.present.nodes.filter(node => node.id !== nodeId),
        edges: state.present.edges.filter(
          edge => edge.from !== nodeId && edge.to !== nodeId,
        ),
      })
    : state;

/** Removes every node of a component (used when the component is deleted). */
export const removeComponentNodes = (
  state: FlowState,
  componentId: string,
): FlowState => {
  const ids = new Set(
    state.present.nodes
      .filter(node => node.componentId === componentId)
      .map(node => node.id),
  );
  if (!ids.size) return state;
  return pushHistory(state, {
    nodes: state.present.nodes.filter(node => !ids.has(node.id)),
    edges: state.present.edges.filter(
      edge => !ids.has(edge.from) && !ids.has(edge.to),
    ),
  });
};

export const undo = (state: FlowState): FlowState =>
  state.past.length
    ? {
        present: state.past[state.past.length - 1],
        past: state.past.slice(0, -1),
        future: [state.present, ...state.future],
      }
    : state;

export const redo = (state: FlowState): FlowState =>
  state.future.length
    ? {
        present: state.future[0],
        past: [...state.past, state.present],
        future: state.future.slice(1),
      }
    : state;

/* -------------------------------- Viewport -------------------------------- */

export const clampZoom = (zoom: number): number =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * 100) / 100));

/** Zooms keeping the world point under (anchorX, anchorY) fixed on screen. */
export const zoomAt = (
  viewport: Viewport,
  nextZoom: number,
  anchorX: number,
  anchorY: number,
): Viewport => {
  const zoom = clampZoom(nextZoom);
  const worldX = (anchorX - viewport.panX) / viewport.zoom;
  const worldY = (anchorY - viewport.panY) / viewport.zoom;
  return { zoom, panX: anchorX - worldX * zoom, panY: anchorY - worldY * zoom };
};

/** Viewport that shows every node, centered, with some padding. */
export const fitViewport = (
  nodes: FlowNode[],
  width: number,
  height: number,
  padding = 40,
): Viewport => {
  if (!nodes.length || width <= 0 || height <= 0) {
    return { zoom: 1, panX: 0, panY: 0 };
  }
  const minX = Math.min(...nodes.map(node => node.x));
  const minY = Math.min(...nodes.map(node => node.y));
  const maxX = Math.max(...nodes.map(node => node.x + NODE_WIDTH));
  const maxY = Math.max(...nodes.map(node => node.y + NODE_HEIGHT));
  const zoom = clampZoom(
    Math.min(
      (width - padding * 2) / (maxX - minX),
      (height - padding * 2) / (maxY - minY),
      1,
    ),
  );
  return {
    zoom,
    panX: (width - (maxX - minX) * zoom) / 2 - minX * zoom,
    panY: (height - (maxY - minY) * zoom) / 2 - minY * zoom,
  };
};

/** Screen point (relative to the canvas) to world coordinates. */
export const toWorld = (
  viewport: Viewport,
  screenX: number,
  screenY: number,
) => ({
  x: (screenX - viewport.panX) / viewport.zoom,
  y: (screenY - viewport.panY) / viewport.zoom,
});

export interface Point {
  x: number;
  y: number;
}

/** Straight run kept before a connection turns, so it never hugs a port. */
export const EDGE_MARGIN = 28;
const EDGE_RADIUS = 14;

/**
 * Orthogonal route between the output port of `from` and the input port of
 * `to`. Forward connections turn in the gap between the nodes. When the
 * target is behind or below, the route leaves to the right, runs through the
 * free channel between the rows and enters the target from its left, so it
 * never crosses the nodes it joins.
 */
export const edgePoints = (from: FlowNode, to: FlowNode): Point[] => {
  const x1 = from.x + NODE_WIDTH;
  const y1 = from.y + NODE_HEIGHT / 2;
  const x2 = to.x;
  const y2 = to.y + NODE_HEIGHT / 2;
  const exitX = x1 + EDGE_MARGIN;
  const enterX = x2 - EDGE_MARGIN;

  // The target is to the right: turn in whatever gap there is between nodes.
  if (x2 - x1 >= EDGE_RADIUS * 2) {
    if (y1 === y2)
      return [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ];
    const midX = (x1 + x2) / 2;
    return [
      { x: x1, y: y1 },
      { x: midX, y: y1 },
      { x: midX, y: y2 },
      { x: x2, y: y2 },
    ];
  }

  const fromBottom = from.y + NODE_HEIGHT;
  const toBottom = to.y + NODE_HEIGHT;
  const roomBelow = to.y - fromBottom;
  const roomAbove = from.y - toBottom;
  let channelY: number;
  if (roomBelow >= EDGE_RADIUS * 2) channelY = (fromBottom + to.y) / 2;
  else if (roomAbove >= EDGE_RADIUS * 2) channelY = (toBottom + from.y) / 2;
  else channelY = Math.max(fromBottom, toBottom) + EDGE_MARGIN;

  return [
    { x: x1, y: y1 },
    { x: exitX, y: y1 },
    { x: exitX, y: channelY },
    { x: enterX, y: channelY },
    { x: enterX, y: y2 },
    { x: x2, y: y2 },
  ];
};

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

const towards = (from: Point, to: Point, amount: number): Point => {
  const length = distance(from, to) || 1;
  return {
    x: from.x + ((to.x - from.x) * amount) / length,
    y: from.y + ((to.y - from.y) * amount) / length,
  };
};

/** SVG path through the points with rounded corners. */
export const roundedPath = (points: Point[], radius = EDGE_RADIUS): string => {
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const corner = points[i];
    const r = Math.min(
      radius,
      distance(points[i - 1], corner) / 2,
      distance(corner, points[i + 1]) / 2,
    );
    const start = towards(corner, points[i - 1], r);
    const end = towards(corner, points[i + 1], r);
    d += ` L ${start.x} ${start.y} Q ${corner.x} ${corner.y} ${end.x} ${end.y}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last.x} ${last.y}`;
};

/** Point halfway along the polyline (where the disconnect button goes). */
const polylineMiddle = (points: Point[]): Point => {
  const lengths = points.slice(1).map((p, i) => distance(points[i], p));
  let remaining = lengths.reduce((sum, value) => sum + value, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i]) {
      return towards(points[i], points[i + 1], remaining);
    }
    remaining -= lengths[i];
  }
  return points[points.length - 1];
};

export const edgePath = (
  from: FlowNode,
  to: FlowNode,
): { d: string; midX: number; midY: number } => {
  const points = edgePoints(from, to);
  const middle = polylineMiddle(points);
  return { d: roundedPath(points), midX: middle.x, midY: middle.y };
};

/** Smooth curve used only while a connection is being dragged. */
export const pathBetween = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { d: string; midX: number; midY: number } => {
  const offset = Math.max(60, Math.abs(x2 - x1) / 2);
  return {
    d: `M ${x1} ${y1} C ${x1 + offset} ${y1}, ${
      x2 - offset
    } ${y2}, ${x2} ${y2}`,
    midX: (x1 + x2) / 2,
    midY: (y1 + y2) / 2,
  };
};
