export function normalizeAnalyzerGraph(content, headings) {
  const result = JSON.parse(content);
  if (
    !result ||
    typeof result.title !== "string" ||
    result.title.length > 500 ||
    !Array.isArray(result.nodes) ||
    !result.nodes.length || result.nodes.length > 200 ||
    !Array.isArray(result.edges) ||
    result.edges.length > 1000
  ) {
    throw new Error("The LLM response does not match the required graph schema");
  }

  const validAnchors = new Set(
    headings
      .map((heading) => heading.anchor)
      .filter((anchor) => anchor !== null),
  );

  const nodes = result.nodes.map((node) => {
    if (
      !node ||
      typeof node.id !== "string" || !node.id.trim() || node.id.length > 200 ||
      typeof node.label !== "string" || !node.label.trim() || node.label.length > 500 ||
      typeof node.summary !== "string" || node.summary.length > 5000 ||
      (node.search_query !== undefined && (typeof node.search_query !== "string" || node.search_query.length > 200)) ||
      (node.search_query_uk !== undefined && (typeof node.search_query_uk !== "string" || node.search_query_uk.length > 200)) ||
      (node.anchor !== null && typeof node.anchor !== "string")
    ) {
      throw new Error("The LLM response contains a node that does not match the required schema");
    }

    return {
      id: node.id,
      label: node.label,
      summary: node.summary,
      search_query: node.search_query?.trim() || null,
      search_query_uk: node.search_query_uk?.trim() || null,
      anchor: node.anchor !== null && validAnchors.has(node.anchor) ? node.anchor : null,
    };
  });

  const edges = result.edges.map((edge) => {
    if (
      !edge ||
      typeof edge.source !== "string" ||
      typeof edge.target !== "string"
    ) {
      throw new Error("The LLM response contains an edge that does not match the required schema");
    }

    return { source: edge.source, target: edge.target };
  });

  const ids = new Set(nodes.map((node) => node.id));
  if (ids.size !== nodes.length || edges.some((edge) => !ids.has(edge.source) || !ids.has(edge.target))) {
    throw new Error("The LLM response contains duplicate topics or invalid connections");
  }

  return { title: result.title, nodes, edges };
}
