import { useEffect, useMemo, useRef } from "react";
import { Background, Controls, Handle, Position, ReactFlow, useReactFlow } from "@xyflow/react";
import { layoutGraph } from "../utils/graph.js";

function TopicNode({ data }) {
  return (
    <div className={`topic-node ${data.selected ? "selected" : ""} ${data.central ? "central" : ""}`}>
      <Handle type="target" position={Position.Top} />
      <span className="node-dot" />
      <span className="node-label">{data.label}</span>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = { topic: TopicNode };

function FitOnResize({ container }) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    let timer;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => fitView({ padding: 0.3 }), 80);
    });
    if (container.current) observer.observe(container.current);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [container, fitView]);
  return null;
}

export default function KnowledgeMap({ t, graph, result, selectedId, onSelectTopic }) {
  const containerRef = useRef(null);
  const flow = useMemo(() => layoutGraph(graph, selectedId), [graph, selectedId]);

  return (
    <div className="graph-card" ref={containerRef}>
      <div className="graph-tag"><span className="pulse-dot" /> {result ? graph.title : t.exampleMap} <span className="tag-count">{graph.nodes.length} {t.topics}</span></div>
      {graph.nodes.length ? <ReactFlow key={result?.source || "demo"} nodes={flow.nodes} edges={flow.edges} nodeTypes={nodeTypes} onNodeClick={(_, node) => onSelectTopic(node.id)} nodesDraggable={false} nodesConnectable={false} fitView fitViewOptions={{ padding: 0.35 }} minZoom={0.12} maxZoom={1.8} proOptions={{ hideAttribution: true }} aria-label={t.graphLabel} ariaLabelConfig={{ "controls.ariaLabel": t.controls, "controls.zoomIn.ariaLabel": t.zoomIn, "controls.zoomOut.ariaLabel": t.zoomOut, "controls.fitView.ariaLabel": t.fitView, "node.a11yDescription.default": t.nodeDescription, "node.a11yDescription.keyboardDisabled": t.nodeDescription, "edge.a11yDescription.default": t.edgeDescription }}>
        <Background color="#18313a" gap={36} size={1} />
        <Controls showInteractive={false} position="top-left" />
        <FitOnResize container={containerRef} />
      </ReactFlow> : <div className="empty-map">{t.noGraph}</div>}
      <div className="graph-bottom"><span>{graph.edges.length} {t.connections}</span><span>{t.zoomHint}</span></div>
    </div>
  );
}
