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

export const NODE_WIDTH = 240;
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

/** Cubic bezier path between an output port and an input port. */
export const edgePath = (
  from: FlowNode,
  to: FlowNode,
): { d: string; midX: number; midY: number } => {
  const x1 = from.x + NODE_WIDTH;
  const y1 = from.y + NODE_HEIGHT / 2;
  const x2 = to.x;
  const y2 = to.y + NODE_HEIGHT / 2;
  return pathBetween(x1, y1, x2, y2);
};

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
