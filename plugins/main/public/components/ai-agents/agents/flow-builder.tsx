import React, {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  EuiBadge,
  EuiButton,
  EuiButtonIcon,
  EuiFlexGroup,
  EuiFlexItem,
  EuiIcon,
  EuiText,
  EuiToolTip,
} from '@elastic/eui';
import {
  AgentComponent,
  COMPONENT_TYPES,
  FlowNode,
  HarnessConfig,
} from '../../../../common/ai-agents';
import { modelLabel, TYPE_VISUALS } from './component-visuals';
import { DRAG_MIME } from './components-panel';
import {
  addNode,
  commitMove,
  connect,
  edgePath,
  fitViewport,
  FlowState,
  moveNodeTransient,
  NODE_HEIGHT,
  NODE_WIDTH,
  pathBetween,
  redo,
  removeEdge,
  removeNode,
  toWorld,
  undo,
  Viewport,
  zoomAt,
  ZOOM_STEP,
} from './flow-state';

export type Selection = {
  type: 'node' | 'edge' | 'component';
  id: string;
} | null;

interface Props {
  components: AgentComponent[];
  defaults: HarnessConfig;
  flow: FlowState;
  setFlow: Dispatch<SetStateAction<FlowState>>;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onNotify: (message: string) => void;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
}

interface DragState {
  nodeId: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  before: FlowState['present'];
}

export const FlowBuilder = ({
  components,
  defaults,
  flow,
  setFlow,
  selection,
  onSelect,
  onNotify,
  dirty,
  saving,
  onSave,
}: Props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<Viewport>({
    zoom: 1,
    panX: 24,
    panY: 24,
  });
  const [panning, setPanning] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [pending, setPending] = useState<{
    from: string;
    x: number;
    y: number;
  } | null>(null);
  const [hoverTarget, setHoverTarget] = useState<string | null>(null);

  // Pointer handlers outlive a render, so they read the latest values from refs.
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const dragRef = useRef<DragState | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);

  const componentById = useMemo(
    () => new Map(components.map(component => [component.id, component])),
    [components],
  );
  const nodes = flow.present.nodes.filter(node =>
    componentById.has(node.componentId),
  );
  const nodeById = useMemo(
    () => new Map(nodes.map(node => [node.id, node])),
    [nodes],
  );

  const fit = useCallback(() => {
    const element = containerRef.current;
    if (!element) return;
    setViewport(
      fitViewport(
        flowRef.current.present.nodes,
        element.clientWidth,
        element.clientHeight,
      ),
    );
  }, []);

  useEffect(() => {
    fit();
  }, [fit]);

  // Ctrl/Cmd + wheel zooms around the pointer; the plain wheel pans.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const current = viewportRef.current;
      if (event.ctrlKey || event.metaKey) {
        const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
        setViewport(
          zoomAt(
            current,
            current.zoom * factor,
            event.clientX - rect.left,
            event.clientY - rect.top,
          ),
        );
      } else {
        setViewport({
          ...current,
          panX: current.panX - event.deltaX,
          panY: current.panY - event.deltaY,
        });
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = (step: number) => {
    const element = containerRef.current;
    if (!element) return;
    setViewport(current =>
      zoomAt(
        current,
        current.zoom + step,
        element.clientWidth / 2,
        element.clientHeight / 2,
      ),
    );
  };

  const focusCanvas = () => containerRef.current?.focus();

  /* ------------------------------ Node dragging ------------------------------ */

  const onNodePointerDown = (event: React.PointerEvent, node: FlowNode) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    focusCanvas();
    onSelect({ type: 'node', id: node.id });
    dragRef.current = {
      nodeId: node.id,
      startX: event.clientX,
      startY: event.clientY,
      origX: node.x,
      origY: node.y,
      before: flowRef.current.present,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onNodePointerMove = (event: React.PointerEvent, node: FlowNode) => {
    const drag = dragRef.current;
    if (!drag || drag.nodeId !== node.id) return;
    const { zoom } = viewportRef.current;
    // React 16 reuses event objects: read them now, not inside the updater,
    // which runs later when the event fields are already cleared.
    const x = drag.origX + (event.clientX - drag.startX) / zoom;
    const y = drag.origY + (event.clientY - drag.startY) / zoom;
    setFlow(state => moveNodeTransient(state, drag.nodeId, x, y));
  };

  const onNodePointerUp = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setFlow(state => commitMove(state, drag.before));
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  /* ------------------------------- Connecting ------------------------------- */

  const nodeIdAt = (x: number, y: number): string | null => {
    const hit = (
      document.elementFromPoint(x, y) as HTMLElement | null
    )?.closest('[data-node-id]');
    return hit ? hit.getAttribute('data-node-id') : null;
  };

  const startConnect = (event: React.PointerEvent, node: FlowNode) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const rect = (containerRef.current as HTMLElement).getBoundingClientRect();
    const point = (clientX: number, clientY: number) =>
      toWorld(viewportRef.current, clientX - rect.left, clientY - rect.top);
    onSelect({ type: 'node', id: node.id });
    setPending({ from: node.id, ...point(event.clientX, event.clientY) });

    const move = (moveEvent: PointerEvent) => {
      setPending({
        from: node.id,
        ...point(moveEvent.clientX, moveEvent.clientY),
      });
      setHoverTarget(nodeIdAt(moveEvent.clientX, moveEvent.clientY));
    };
    const up = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setPending(null);
      setHoverTarget(null);
      const target = nodeIdAt(upEvent.clientX, upEvent.clientY);
      if (target && target !== node.id) {
        const result = connect(flowRef.current, node.id, target);
        if (result.error) onNotify(result.error);
        else setFlow(result.state);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /* --------------------------- Panning, keys and drop --------------------------- */

  const onCanvasPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.focus();
    onSelect(null);
    panRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      panX: viewportRef.current.panX,
      panY: viewportRef.current.panY,
    };
    setPanning(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onCanvasPointerMove = (event: React.PointerEvent) => {
    const pan = panRef.current;
    if (!pan) return;
    const panX = pan.panX + event.clientX - pan.startX;
    const panY = pan.panY + event.clientY - pan.startY;
    setViewport(current => ({ ...current, panX, panY }));
  };

  const onCanvasPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    panRef.current = null;
    setPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const removeSelection = () => {
    if (selection?.type === 'node') {
      setFlow(state => removeNode(state, selection.id));
      onSelect(null);
    } else if (selection?.type === 'edge') {
      setFlow(state => removeEdge(state, selection.id));
      onSelect(null);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const withModifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const shift = event.shiftKey;
    if (withModifier && key === 'z') {
      event.preventDefault();
      setFlow(state => (shift ? redo(state) : undo(state)));
    } else if (withModifier && key === 'y') {
      event.preventDefault();
      setFlow(redo);
    } else if (key === 'delete' || key === 'backspace') {
      event.preventDefault();
      removeSelection();
    }
  };

  const hasDragData = (event: React.DragEvent) =>
    Array.from(event.dataTransfer.types).includes(DRAG_MIME);

  const onDragOver = (event: React.DragEvent) => {
    if (!hasDragData(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDropping(true);
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDropping(false);
    const componentId = event.dataTransfer.getData(DRAG_MIME);
    if (!componentId || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const point = toWorld(
      viewportRef.current,
      event.clientX - rect.left,
      event.clientY - rect.top,
    );
    const result = addNode(
      flowRef.current,
      componentId,
      point.x - NODE_WIDTH / 2,
      point.y - NODE_HEIGHT / 2,
    );
    const existing = nodes.find(node => node.componentId === componentId);
    if (result.error) {
      onNotify(result.error);
      if (existing) onSelect({ type: 'node', id: existing.id });
      return;
    }
    setFlow(result.state);
    const added = result.state.present.nodes.find(
      node => node.componentId === componentId,
    );
    if (added) onSelect({ type: 'node', id: added.id });
  };

  /* --------------------------------- Rendering --------------------------------- */

  const pendingSource = pending ? nodeById.get(pending.from) : undefined;

  return (
    <div className='wzAiAgentsColumn'>
      <div className='wzAiAgentsColumn__header'>
        <EuiFlexGroup alignItems='center' gutterSize='s' responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiIcon type='merge' size='l' />
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiText>
              <h3>Flow builder</h3>
            </EuiText>
          </EuiFlexItem>
          {dirty && (
            <EuiFlexItem grow={false}>
              <EuiBadge color='warning'>Unsaved changes</EuiBadge>
            </EuiFlexItem>
          )}
        </EuiFlexGroup>
        <EuiFlexGroup alignItems='center' gutterSize='xs' responsive={false}>
          <EuiFlexItem grow={false}>
            <EuiToolTip content='Undo (Ctrl+Z)'>
              <EuiButtonIcon
                iconType='editorUndo'
                aria-label='Undo'
                isDisabled={!flow.past.length}
                onClick={() => setFlow(undo)}
              />
            </EuiToolTip>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiToolTip content='Redo (Ctrl+Shift+Z)'>
              <EuiButtonIcon
                iconType='editorRedo'
                aria-label='Redo'
                isDisabled={!flow.future.length}
                onClick={() => setFlow(redo)}
              />
            </EuiToolTip>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButtonIcon
              iconType='minusInCircle'
              aria-label='Zoom out'
              onClick={() => zoomBy(-ZOOM_STEP)}
            />
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiText size='s' textAlign='center'>
              <strong>{Math.round(viewport.zoom * 100)}%</strong>
            </EuiText>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButtonIcon
              iconType='plusInCircle'
              aria-label='Zoom in'
              onClick={() => zoomBy(ZOOM_STEP)}
            />
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiToolTip content='Fit to view'>
              <EuiButtonIcon
                iconType='expand'
                aria-label='Fit to view'
                onClick={fit}
              />
            </EuiToolTip>
          </EuiFlexItem>
          <EuiFlexItem grow={false}>
            <EuiButton
              fill
              size='s'
              iconType='save'
              isLoading={saving}
              onClick={onSave}
            >
              Save flow
            </EuiButton>
          </EuiFlexItem>
        </EuiFlexGroup>
      </div>

      <div
        ref={containerRef}
        className={`wzAiFlow ${panning ? 'wzAiFlow--panning' : ''} ${
          dropping ? 'wzAiFlow--dropping' : ''
        }`}
        style={{
          backgroundSize: `${20 * viewport.zoom}px ${20 * viewport.zoom}px`,
          backgroundPosition: `${viewport.panX}px ${viewport.panY}px`,
        }}
        tabIndex={0}
        role='application'
        aria-label='Flow builder canvas. Drag components here, drag between ports to connect, Delete removes the selection.'
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onPointerUp={onCanvasPointerUp}
        onKeyDown={onKeyDown}
        onDragOver={onDragOver}
        onDragLeave={() => setDropping(false)}
        onDrop={onDrop}
      >
        {!nodes.length && (
          <div className='wzAiFlow__empty'>
            <EuiText color='subdued' textAlign='center'>
              <p>Drag components from the left panel onto the canvas.</p>
            </EuiText>
          </div>
        )}
        <div
          className='wzAiFlow__world'
          style={{
            transform: `translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.zoom})`,
          }}
        >
          <svg className='wzAiFlow__edges' aria-hidden='true'>
            {flow.present.edges.map(edge => {
              const from = nodeById.get(edge.from);
              const to = nodeById.get(edge.to);
              if (!from || !to) return null;
              const { d, midX, midY } = edgePath(from, to);
              const selected =
                selection?.type === 'edge' && selection.id === edge.id;
              return (
                <g
                  key={edge.id}
                  className={`wzAiFlowEdge ${
                    selected ? 'wzAiFlowEdge--selected' : ''
                  }`}
                >
                  <path className='wzAiFlowEdge__path' d={d} />
                  <path
                    className='wzAiFlowEdge__hit'
                    d={d}
                    onPointerDown={event => event.stopPropagation()}
                    onClick={event => {
                      event.stopPropagation();
                      focusCanvas();
                      onSelect({ type: 'edge', id: edge.id });
                    }}
                  />
                  {selected && (
                    <g>
                      <circle
                        className='wzAiFlowEdge__remove'
                        cx={midX}
                        cy={midY}
                        r={11}
                        role='button'
                        aria-label='Disconnect'
                        onPointerDown={event => event.stopPropagation()}
                        onClick={event => {
                          event.stopPropagation();
                          removeSelection();
                        }}
                      />
                      <text
                        className='wzAiFlowEdge__removeIcon'
                        x={midX}
                        y={midY}
                      >
                        ×
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
            {pending && pendingSource && (
              <g className='wzAiFlowEdge wzAiFlowEdge--pending'>
                <path
                  className='wzAiFlowEdge__path'
                  d={
                    pathBetween(
                      pendingSource.x + NODE_WIDTH,
                      pendingSource.y + NODE_HEIGHT / 2,
                      pending.x,
                      pending.y,
                    ).d
                  }
                />
              </g>
            )}
          </svg>

          {nodes.map(node => {
            const component = componentById.get(
              node.componentId,
            ) as AgentComponent;
            const visual = TYPE_VISUALS[component.type];
            const selected =
              selection?.type === 'node' && selection.id === node.id;
            return (
              <div
                key={node.id}
                data-node-id={node.id}
                role='button'
                aria-pressed={selected}
                aria-label={`${component.name}, ${
                  COMPONENT_TYPES[component.type].label
                }, ${modelLabel(component, defaults)}`}
                className={`wzAiFlowNode ${
                  selected ? 'wzAiFlowNode--selected' : ''
                } ${component.enabled ? '' : 'wzAiFlowNode--disabled'} ${
                  hoverTarget === node.id && pending?.from !== node.id
                    ? 'wzAiFlowNode--connectTarget'
                    : ''
                }`}
                style={{
                  left: node.x,
                  top: node.y,
                  width: NODE_WIDTH,
                  height: NODE_HEIGHT,
                }}
                onPointerDown={event => onNodePointerDown(event, node)}
                onPointerMove={event => onNodePointerMove(event, node)}
                onPointerUp={onNodePointerUp}
              >
                <span className='wzAiFlowPort wzAiFlowPort--in' />
                <span
                  className='wzAiFlowPort wzAiFlowPort--out'
                  title='Drag to another node to connect'
                  onPointerDown={event => startConnect(event, node)}
                />
                <div className='wzAiFlowNode__head'>
                  <EuiIcon type={visual.icon} size='l' color='primary' />
                  <div className='wzAiFlowNode__title'>
                    <div className='wzAiFlowNode__name'>{component.name}</div>
                    <EuiBadge color={visual.color}>
                      {COMPONENT_TYPES[component.type].label}
                    </EuiBadge>
                  </div>
                </div>
                <div className='wzAiFlowNode__model'>
                  <EuiIcon type='gear' size='s' />
                  <span>Model: {modelLabel(component, defaults)}</span>
                </div>
                {selected && (
                  <EuiButtonIcon
                    className='wzAiFlowNode__remove'
                    iconType='cross'
                    color='danger'
                    display='fill'
                    size='s'
                    aria-label={`Remove ${component.name} from the flow`}
                    onPointerDown={event => event.stopPropagation()}
                    onClick={removeSelection}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
