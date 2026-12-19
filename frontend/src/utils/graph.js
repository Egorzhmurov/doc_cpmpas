export function layoutGraph(graph, selectedId) {
  const count = graph.nodes.length;
  const radius = Math.max(220, count * 32);
  const nodes = graph.nodes.map((node, index) => {
    const angle = (2 * Math.PI * (index - 1)) / Math.max(count - 1, 1) - Math.PI / 2;
    return {
      id: node.id,
      type: "topic",
      position: {
        x: index === 0 ? 0 : Math.cos(angle) * radius,
        y: index === 0 ? 0 : Math.sin(angle) * radius,
      },
      data: { label: node.label, index: index + 1, selected: node.id === selectedId, central: index === 0 },
    };
  });
  const ids = new Set(nodes.map((node) => node.id));
  const edges = graph.edges
    .filter((edge) => ids.has(edge.source) && ids.has(edge.target))
    .map((edge, index) => ({
      id: `${edge.source}-${edge.target}-${index}`,
      source: edge.source,
      target: edge.target,
      type: "straight",
      animated: edge.source === selectedId || edge.target === selectedId,
    }));

  return { nodes, edges };
}

export function sourceLink(url, anchor) {
  const source = new URL(url);
  source.hash = anchor || "";
  return source.href;
}
