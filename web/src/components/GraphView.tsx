import { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { type Core, type ElementDefinition, type StylesheetJson } from 'cytoscape';
import fcose from 'cytoscape-fcose';
import dagre from 'cytoscape-dagre';
import { AlertTriangle, FolderTree, Minus, Plus, Route, X } from 'lucide-react';
import { useStore } from '../store';
import { callTrace, chain, edgeKey, GROUP_COLORS, inScope, moduleMetrics, SEVERITY_META, symbolLabel, symbolMetrics, topGroup } from '../lib/graphIndex';
import { Button } from './ui';

cytoscape.use(fcose);
cytoscape.use(dagre);

/** Above this many nodes the force-directed layout gets slow in the browser; ask before rendering. */
const MAX_RENDER = 1500;
/** Module level: above this many files in scope, `auto` mode shows one node per folder. */
const CLUSTER_THRESHOLD = 80;

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function buildStyle(): StylesheetJson {
  const edge = cssVar('--graph-edge');
  const label = cssVar('--graph-label');
  const border = cssVar('--graph-node-border');
  const accent = cssVar('--accent');
  return [
    {
      selector: 'node',
      style: {
        'background-color': 'data(color)',
        width: 'data(size)',
        height: 'data(size)',
        label: 'data(label)',
        color: label,
        'font-size': 12,
        'font-family': 'ui-sans-serif, system-ui, sans-serif',
        'text-valign': 'bottom',
        'text-margin-y': 4,
        'text-wrap': 'ellipsis',
        'text-max-width': '140px',
        'min-zoomed-font-size': 7,
        'border-width': 2,
        'border-color': border,
        'transition-property': 'opacity',
        'transition-duration': 150,
      },
    },
    { selector: 'node[shape]', style: { shape: 'data(shape)' as never } },
    {
      selector: ':parent',
      style: {
        'background-color': cssVar('--graph-group'),
        'background-opacity': 0.045,
        'border-width': 1,
        'border-style': 'dashed',
        'border-color': cssVar('--graph-group-border'),
        label: 'data(label)',
        'text-valign': 'top',
        'text-halign': 'center',
        'text-margin-y': -4,
        'font-size': 11,
        'font-weight': 600,
        color: cssVar('--ink-2'),
        padding: '14px',
        shape: 'round-rectangle',
      },
    },
    { selector: 'node.entry', style: { 'border-color': accent, 'border-width': 3 } },
    { selector: 'node.in-cycle', style: { 'border-color': '#e0442e', 'border-width': 3 } },
    {
      selector: 'edge',
      style: {
        width: 1.2,
        'line-color': edge,
        'target-arrow-color': edge,
        'target-arrow-shape': 'triangle',
        'arrow-scale': 0.8,
        'curve-style': 'bezier',
        opacity: 0.85,
      },
    },
    { selector: 'edge.type-only', style: { 'line-style': 'dashed', 'line-dash-pattern': [4, 4] } },
    { selector: 'edge.dynamic', style: { 'line-style': 'dotted' } },
    { selector: 'edge.ref', style: { 'line-style': 'dashed', 'line-dash-pattern': [2, 3] } },
    { selector: 'edge.cycle', style: { 'line-color': '#e0442e', 'target-arrow-color': '#e0442e', width: 2 } },
    { selector: 'edge.violation', style: { 'line-color': '#e38a12', 'target-arrow-color': '#e38a12', width: 2 } },
    { selector: '.faded', style: { opacity: 0.08 } },
    { selector: 'node.hl', style: { opacity: 1 } },
    { selector: 'edge.hl-edge', style: { opacity: 1, width: 2.4, 'line-color': accent, 'target-arrow-color': accent, 'z-index': 10 } },
    { selector: 'edge.hl-edge.cycle', style: { 'line-color': '#e0442e', 'target-arrow-color': '#e0442e' } },
    { selector: 'node.selected', style: { 'border-color': accent, 'border-width': 4, 'font-weight': 700, 'z-index': 20 } },
    { selector: 'node.trace-root', style: { 'border-color': accent, 'border-width': 5 } },
    { selector: 'node.hover', style: { 'font-weight': 700 } },
    { selector: 'node.trace', style: { 'text-wrap': 'wrap', 'text-max-width': '150px', 'text-valign': 'bottom', 'font-size': 11 } },
    // Folder summary nodes
    { selector: 'node.cluster', style: { 'text-wrap': 'wrap', 'text-max-width': '160px', 'font-size': 13, 'font-weight': 600, 'border-width': 0, 'background-opacity': 0.88, 'min-zoomed-font-size': 0 } },
    { selector: 'node.cluster.in-cycle', style: { 'border-width': 4, 'border-color': '#e0442e' } },
    { selector: 'edge.weighted', style: { width: 'data(weight)', 'arrow-scale': 1, opacity: 0.55 } },
    // Large graphs: quieter edges, labels only once zoomed in
    { selector: 'node.dense', style: { 'min-zoomed-font-size': 10 } },
    { selector: 'edge.dense', style: { opacity: 0.22, width: 0.8, 'arrow-scale': 0.6 } },
    { selector: 'edge.dense.cycle', style: { opacity: 0.9, width: 1.6 } },
    { selector: 'edge.dense.violation', style: { opacity: 0.8, width: 1.4 } },
    // highlight rules must win over the "dense" rules above
    { selector: 'edge.hl-edge', style: { opacity: 1, width: 2.2, 'line-color': accent, 'target-arrow-color': accent, 'arrow-scale': 0.9, 'z-index': 10 } },
    { selector: 'edge.weighted.hl-edge', style: { width: 'data(weight)' } },
    { selector: 'edge.hl-edge.cycle', style: { 'line-color': '#e0442e', 'target-arrow-color': '#e0442e' } },
    { selector: '.faded', style: { opacity: 0.08 } },
    { selector: 'node.hl', style: { opacity: 1, 'min-zoomed-font-size': 0 } },
    { selector: 'node.selected', style: { 'min-zoomed-font-size': 0 } },
    { selector: 'node.cluster.dense', style: { 'min-zoomed-font-size': 0 } },
  ];
}

const MAX_CLUSTER_NODES = 40;

/**
 * Groups module ids (all below `prefix`) into folder units for the summary view.
 * Starts one level below `prefix`, then repeatedly opens the largest folder into its
 * children (sub-folders and loose files) as long as the total stays <= `maxNodes`.
 * Returns module id -> unit (a folder path); files that end up on their own map to nothing.
 */
function splitFolders(ids: string[], prefix: string, maxNodes: number): Map<string, string> {
  const childUnit = (id: string, folderPrefix: string) => {
    const rest = id.slice(folderPrefix.length);
    const slash = rest.indexOf('/');
    return slash === -1 ? null : folderPrefix + rest.slice(0, slash);
  };
  // unit (folder path or `file:` id) -> member ids
  let units = new Map<string, string[]>();
  for (const id of ids) {
    const u = childUnit(id, prefix) ?? `file:${id}`;
    units.set(u, [...(units.get(u) ?? []), id]);
  }
  const blocked = new Set<string>();
  for (;;) {
    const candidates = [...units].filter(([u, m]) => !u.startsWith('file:') && !blocked.has(u) && m.length > 1).sort((a, b) => b[1].length - a[1].length);
    if (!candidates.length) break;
    const [folder, members] = candidates[0];
    const children = new Map<string, string[]>();
    for (const id of members) {
      const u = childUnit(id, folder + '/') ?? `file:${id}`;
      children.set(u, [...(children.get(u) ?? []), id]);
    }
    if (children.size < 2 || units.size - 1 + children.size > maxNodes) {
      blocked.add(folder);
      continue;
    }
    const next = new Map(units);
    next.delete(folder);
    for (const [u, m] of children) next.set(u, m);
    units = next;
  }
  const out = new Map<string, string>();
  for (const [u, m] of units) if (!u.startsWith('file:')) for (const id of m) out.set(id, u);
  return out;
}

/** Force-directed layout (fCoSE) tuned to graph size so large graphs spread out instead of piling up. */
function forceLayout(n: number, animate: boolean) {
  return {
    name: 'fcose',
    quality: 'default',
    randomize: true,
    animate: animate && n < 200,
    animationDuration: 400,
    nodeRepulsion: () => (n > 400 ? 30000 : n > 150 ? 12000 : 6500),
    idealEdgeLength: (edge: { data: (k: string) => unknown }) => (edge.data('weight') ? 150 : n > 400 ? 140 : n > 150 ? 100 : 70),
    edgeElasticity: () => 0.25,
    nodeSeparation: 90,
    numIter: n > 800 ? 1500 : 2500,
    nestingFactor: 0.1,
    gravity: n > 150 ? 0.12 : 0.3,
    gravityCompound: 0.8,
    gravityRangeCompound: 1.8,
    tile: true,
    tilingPaddingVertical: 24,
    tilingPaddingHorizontal: 24,
    packComponents: true,
    nodeDimensionsIncludeLabels: true,
  };
}

export function GraphView() {
  const s = useStore();
  const { result, index, level, scope, filters, trace, selected, chainDirection, chainDepth, highlightCycle, dark } = s;
  const containerRef = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const [force, setForce] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const handlers = useRef(s);
  handlers.current = s;

  const traceData = useMemo(() => (trace && index ? callTrace(index, trace.root, trace.direction, trace.depth) : null), [trace, index]);

  /** Elements for the current level/scope/filters. */
  const elements = useMemo<{
    list: ElementDefinition[];
    nodeCount: number;
    groups: string[];
    clustered: boolean;
    clusterOf: Map<string, string>;
    clusterSummary: { folders: number; files: number } | null;
  }>(() => {
    const clusterOf = new Map<string, string>();
    let clustered = false;
    let clusterSummary: { folders: number; files: number } | null = null;
    if (!result || !index) return { list: [], nodeCount: 0, groups: [], clustered, clusterOf, clusterSummary };
    const groupColor = (g: string) => GROUP_COLORS[Math.max(0, index.topFolders.indexOf(g)) % GROUP_COLORS.length];
    const list: ElementDefinition[] = [];
    const visible = new Set<string>();
    const usedGroups = new Set<string>();

    if (level === 'module') {
      const mods = result.modules.filter((m) => inScope(m.id, scope));
      const ids = new Set(mods.map((m) => m.id));
      const edges = result.moduleEdges.filter((e) => ids.has(e.source) && ids.has(e.target) && !(filters.hideTypeOnly && e.typeOnly));
      const connected = new Set(edges.flatMap((e) => [e.source, e.target]));
      const shown = mods.filter((m) => !filters.hideIsolated || connected.has(m.id));

      // Base folder: the scope, descending through folders that are the only child (e.g. `src/`).
      let base = scope && !ids.has(scope) ? scope : '';
      if (!ids.has(scope)) {
        for (;;) {
          const prefix = base ? base + '/' : '';
          const children = new Set(shown.map((m) => m.id.slice(prefix.length).split('/')[0]));
          const onlyChild = [...children][0];
          if (children.size !== 1 || shown.some((m) => m.id === prefix + onlyChild)) break;
          base = prefix + onlyChild;
        }
      }
      const prefix = base ? base + '/' : '';
      /** Top-level unit under the base folder: the file itself or its first sub-folder. */
      const unitOf = (id: string) => {
        const rest = id.slice(prefix.length);
        const slash = rest.indexOf('/');
        return slash === -1 ? null : prefix + rest.slice(0, slash);
      };

      const wantClusters = filters.clusterMode === 'folders' || (filters.clusterMode === 'auto' && shown.length > CLUSTER_THRESHOLD);
      const unitFolders = new Set(shown.map((m) => unitOf(m.id)).filter((u): u is string => !!u));
      clustered = wantClusters && unitFolders.size > 0 && !ids.has(scope);

      if (clustered) {
        // ---- Folder summary: one node per folder, aggregated edges ----
        // Adaptive: keep splitting the biggest folder into its sub-folders while the overview stays readable.
        const unitMap = splitFolders(shown.map((m) => m.id), prefix, MAX_CLUSTER_NODES);
        const stats = new Map<string, { files: number; cycle: boolean; group: string }>();
        for (const m of shown) {
          const unit = unitMap.get(m.id) ?? null;
          const g = topGroup(m.id);
          usedGroups.add(g);
          if (!unit) {
            visible.add(m.id);
            clusterOf.set(m.id, m.id);
            const { fanIn } = moduleMetrics(index, m.id);
            list.push({
              data: { id: m.id, label: m.name, color: groupColor(g), size: Math.min(60, 18 + 6 * Math.sqrt(fanIn)), shape: 'ellipse' },
              classes: [m.isEntry ? 'entry' : '', index.cyclesByNode.get(m.id)?.some((c) => c.level === 'module' && !c.typeOnly) ? 'in-cycle' : ''].join(' '),
            });
            continue;
          }
          const id = `dir:${unit}`;
          clusterOf.set(m.id, id);
          const st = stats.get(id) ?? { files: 0, cycle: false, group: g };
          st.files++;
          stats.set(id, st);
        }
        const agg = new Map<string, { source: string; target: string; count: number; typeOnly: boolean; cycle: boolean; violation: boolean }>();
        for (const e of edges) {
          const a = clusterOf.get(e.source);
          const b = clusterOf.get(e.target);
          if (!a || !b || a === b) continue;
          const k = edgeKey(a, b);
          const cur = agg.get(k) ?? { source: a, target: b, count: 0, typeOnly: true, cycle: false, violation: false };
          const ek = edgeKey(e.source, e.target);
          cur.count++;
          cur.typeOnly = cur.typeOnly && e.typeOnly;
          cur.cycle = cur.cycle || (index.cycleEdges.has(ek) && !e.typeOnly);
          cur.violation = cur.violation || index.violationsByEdge.has(ek);
          agg.set(k, cur);
        }
        // A folder is "in a cycle" when the cycle crosses into/out of it.
        for (const c of agg.values()) {
          if (c.cycle && agg.get(edgeKey(c.target, c.source))?.cycle) {
            const sa = stats.get(c.source);
            const sb = stats.get(c.target);
            if (sa) sa.cycle = true;
            if (sb) sb.cycle = true;
          }
        }
        for (const [id, st] of stats) {
          visible.add(id);
          const folder = id.slice(4);
          list.push({
            data: { id, label: `${folder.slice(prefix.length)}/\n${st.files} file`, color: groupColor(st.group), size: Math.min(110, 34 + 9 * Math.sqrt(st.files)), shape: 'round-rectangle', folder },
            classes: ['cluster', st.cycle ? 'in-cycle' : ''].join(' '),
          });
        }
        for (const [k, c] of agg) {
          list.push({
            data: { id: `e:${k}`, source: c.source, target: c.target, weight: Math.min(7, 1 + Math.log2(c.count)), count: c.count },
            classes: ['weighted', c.typeOnly ? 'type-only' : '', c.cycle ? 'cycle' : '', c.violation ? 'violation' : ''].join(' '),
          });
        }
        clusterSummary = { folders: stats.size, files: shown.length };
      } else {
        // ---- Every file; one level of grouping boxes (sub-folder under the base) ----
        const groupBoxes = filters.groupByFolder;
        const boxes = new Set<string>();
        for (const m of shown) {
          visible.add(m.id);
          const g = topGroup(m.id);
          usedGroups.add(g);
          const { fanIn } = moduleMetrics(index, m.id);
          const cyc = index.cyclesByNode.get(m.id)?.some((c) => c.level === 'module' && !c.typeOnly);
          // Small graphs keep the exact folder; large ones only the first level, which avoids box-in-box stacking.
          // Large graphs: no boxes (one giant box squeezes everything together); colour already shows the folder.
          const box = !groupBoxes || m.folder === '.' || shown.length > 150 ? null : m.folder.startsWith(prefix) || !prefix ? m.folder : null;
          if (box) boxes.add(box);
          list.push({
            data: { id: m.id, label: m.name, color: groupColor(g), size: Math.min(60, 18 + 6 * Math.sqrt(fanIn)), parent: box ? `dir:${box}` : undefined, shape: 'ellipse' },
            classes: [m.isEntry ? 'entry' : '', cyc ? 'in-cycle' : ''].join(' '),
          });
        }
        for (const f of boxes) {
          const label = prefix && f.startsWith(prefix) ? f.slice(prefix.length) : f;
          list.push({ data: { id: `dir:${f}`, label: label + '/', folder: f } });
        }
        for (const e of edges) {
          if (!visible.has(e.source) || !visible.has(e.target)) continue;
          const k = edgeKey(e.source, e.target);
          list.push({
            data: { id: `e:${k}`, source: e.source, target: e.target },
            classes: [e.typeOnly ? 'type-only' : '', e.kind === 'dynamic' ? 'dynamic' : '', index.cycleEdges.has(k) && !e.typeOnly ? 'cycle' : '', index.violationsByEdge.has(k) ? 'violation' : ''].join(' '),
          });
        }
      }
    } else {
      const syms = traceData
        ? result.symbols.filter((x) => traceData.nodes.has(x.id))
        : result.symbols.filter((x) => inScope(x.module, scope) && filters.kinds[x.kind]);
      const ids = new Set(syms.map((x) => x.id));
      const edges = result.callEdges.filter((e) => ids.has(e.source) && ids.has(e.target) && (!traceData || traceData.edges.has(edgeKey(e.source, e.target))));
      const connected = new Set(edges.flatMap((e) => [e.source, e.target]));
      const group = filters.groupByFolder && !traceData && syms.length <= 150; // file boxes only while they stay readable
      const files = new Set<string>();
      for (const x of syms) {
        if (filters.hideIsolated && !traceData && !connected.has(x.id)) continue;
        visible.add(x.id);
        const g = topGroup(x.module);
        usedGroups.add(g);
        const { calledBy } = symbolMetrics(index, x.id);
        const cyc = index.cyclesByNode.get(x.id)?.length;
        if (group) files.add(x.module);
        list.push({
          data: {
            id: x.id,
            label: traceData ? `${symbolLabel(x)}\n${x.module.split('/').pop()}` : symbolLabel(x),
            color: groupColor(g),
            size: Math.min(48, (x.kind === 'method' ? 12 : 16) + 5 * Math.sqrt(calledBy)),
            parent: group ? `file:${x.module}` : undefined,
            shape: x.kind === 'class' ? 'round-rectangle' : x.kind === 'arrow' ? 'round-diamond' : 'ellipse',
          },
          classes: [cyc ? 'in-cycle' : '', traceData ? 'trace' : ''].join(' '),
        });
      }
      for (const f of files) list.push({ data: { id: `file:${f}`, label: f.split('/').pop(), folder: f } });
      for (const e of edges) {
        if (!visible.has(e.source) || !visible.has(e.target)) continue;
        const k = edgeKey(e.source, e.target);
        list.push({ data: { id: `e:${k}`, source: e.source, target: e.target }, classes: [e.kind === 'ref' ? 'ref' : '', index.cycleEdges.has(k) ? 'cycle' : ''].join(' ') });
      }
    }
    return { list, nodeCount: visible.size, groups: [...usedGroups].sort(), clustered, clusterOf, clusterSummary };
  }, [result, index, level, scope, filters, traceData]);

  const tooBig = elements.nodeCount > MAX_RENDER && !force;

  // Create Cytoscape once.
  useEffect(() => {
    if (!containerRef.current) return;
    // Built-in wheel zoom is turned off: scrolling pans the graph, Cmd/Ctrl + scroll zooms (see onWheel below).
    const cy = cytoscape({ container: containerRef.current, style: buildStyle(), userZoomingEnabled: false, minZoom: 0.05, maxZoom: 4, boxSelectionEnabled: false });
    cyRef.current = cy;
    (window as unknown as { __cy?: Core }).__cy = cy; // handy for debugging in the browser console
    cy.on('tap', 'node', (evt) => {
      const n = evt.target;
      if (n.isParent()) return;
      handlers.current.select(n.id(), { focus: false });
    });
    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        handlers.current.select(null);
        handlers.current.setHighlightCycle(null);
      }
    });
    cy.on('dbltap', 'node', (evt) => {
      const n = evt.target;
      const h = handlers.current;
      const folder = n.data('folder') as string | undefined;
      if (folder) {
        // folder box or folder-summary node: open it
        h.setScope(folder);
        return;
      }
      if (h.level === 'module') {
        h.setScope(n.id());
        h.setLevel('function');
      }
    });
    cy.on('mouseover', 'node', (evt) => {
      const n = evt.target;
      n.addClass('hover');
      const p = evt.renderedPosition;
      const id = n.id().replace(/^(dir|file):/, '');
      setHover({ x: p.x, y: p.y, text: id });
    });
    cy.on('mouseout', 'node', (evt) => {
      evt.target.removeClass('hover');
      setHover(null);
    });
    cy.on('mouseover', 'edge.weighted', (evt) => {
      const e = evt.target;
      const p = evt.renderedPosition;
      const name = (id: string) => id.replace(/^dir:/, '');
      setHover({ x: p.x, y: p.y, text: `${name(e.source().id())} → ${name(e.target().id())}: ${e.data('count')} import` });
    });
    cy.on('mouseout', 'edge', () => setHover(null));
    cy.on('pan zoom', () => setHover(null));
    const container = containerRef.current;
    // Scroll = pan, Cmd/Ctrl + scroll = zoom around the cursor.
    // A trackpad pinch arrives as a wheel event with ctrlKey = true, so pinch-to-zoom keeps working.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setHover(null);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? container.clientHeight : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (e.metaKey || e.ctrlKey) {
        const rect = container.getBoundingClientRect();
        const level = cy.zoom() * Math.exp(-dy * 0.002);
        cy.zoom({ level: Math.min(cy.maxZoom(), Math.max(cy.minZoom(), level)), renderedPosition: { x: e.clientX - rect.left, y: e.clientY - rect.top } });
      } else {
        cy.panBy({ x: -dx, y: -dy });
      }
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    const ro = new ResizeObserver(() => cy.resize());
    ro.observe(container);
    return () => {
      container.removeEventListener('wheel', onWheel);
      ro.disconnect();
      cy.destroy();
    };
  }, []);

  useEffect(() => {
    cyRef.current?.style(buildStyle());
  }, [dark]);

  // Replace elements + run layout when the structure changes.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.elements().remove();
    if (tooBig || elements.list.length === 0) return;
    cy.add(elements.list);
    const n = elements.nodeCount;
    if (n > 250 && !trace) cy.elements().not(':parent').addClass('dense');
    const layout = trace
      ? cy.layout({ name: 'dagre', rankDir: trace.direction === 'callees' ? 'TB' : 'BT', nodeSep: 30, rankSep: 70, nodeDimensionsIncludeLabels: true, animate: false } as never)
      : cy.layout(forceLayout(n, true) as never);
    layout.run();
    cy.fit(undefined, trace ? 70 : 40);
    // Few nodes: fit() zooms in until labels are huge; keep a sensible maximum.
    if (cy.zoom() > 1.1) cy.zoom({ level: 1.1, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
    cy.center();
  }, [elements, tooBig, trace]);

  // Visual state: selection, dependency chain, cycle highlight, trace root.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !index) return;
    cy.batch(() => {
      cy.elements().removeClass('faded hl hl-edge selected trace-root');
      if (trace) cy.getElementById(trace.root).addClass('trace-root');
      const toNode = (id: string) => elements.clusterOf.get(id) ?? id;
      if (highlightCycle && result) {
        const c = result.cycles.find((x) => x.id === highlightCycle);
        if (c) {
          const set = new Set(c.nodes.map(toNode));
          cy.nodes().not(':parent').forEach((n) => {
            if (!set.has(n.id())) n.addClass('faded');
          });
          cy.edges().forEach((e) => {
            if (set.has(e.source().id()) && set.has(e.target().id())) e.addClass('hl-edge');
            else e.addClass('faded');
          });
          return;
        }
      }
      if (!selected) return;
      const node = cy.getElementById(toNode(selected));
      if (node.empty()) return;
      node.addClass('selected');
      if (trace) return;
      let nodes: Set<string>;
      let edges: Set<string>;
      if (selected.startsWith('dir:')) {
        // a folder-summary node: its direct neighbours
        const hood = node.closedNeighborhood();
        nodes = new Set(hood.nodes().map((n) => n.id()));
        edges = new Set(hood.edges().map((e) => edgeKey(e.source().id(), e.target().id())));
      } else {
        const c = chain(index, level, selected, chainDirection, chainDepth, filters.hideTypeOnly);
        nodes = new Set([...c.nodes].map(toNode));
        edges = new Set([...c.edges].map((k) => {
          const [a, b] = k.split('->');
          return edgeKey(toNode(a), toNode(b));
        }));
      }
      cy.nodes().not(':parent').forEach((n) => {
        if (nodes.has(n.id())) n.addClass('hl');
        else n.addClass('faded');
      });
      cy.edges().forEach((e) => {
        if (edges.has(edgeKey(e.source().id(), e.target().id()))) e.addClass('hl-edge');
        else e.addClass('faded');
      });
    });
  }, [selected, chainDirection, chainDepth, highlightCycle, elements, index, level, trace, filters.hideTypeOnly, result]);

  // Centre on a node when requested (search, palette, lists).
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !s.focusRequest) return;
    const node = cy.getElementById(elements.clusterOf.get(s.focusRequest.id) ?? s.focusRequest.id);
    if (node.nonempty()) cy.animate({ center: { eles: node }, zoom: Math.max(cy.zoom(), 1.1) }, { duration: 300 });
  }, [s.focusRequest]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !s.graphCommand) return;
    if (s.graphCommand.type === 'fit') cy.animate({ fit: { eles: cy.elements(), padding: 40 } }, { duration: 300 });
    if (s.graphCommand.type === 'relayout') cy.layout(forceLayout(cy.nodes().not(':parent').length, true) as never).run();
    if (s.graphCommand.type === 'png') {
      const blob = cy.png({ output: 'blob', full: true, scale: 2, bg: cssVar('--panel') }) as unknown as Blob;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${result?.projectName ?? 'graf'}-${level === 'module' ? 'modul' : 'fungsi'}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  }, [s.graphCommand]);

  useEffect(() => setForce(false), [level, scope]);

  const rootSymbol = trace && index ? index.symbols.get(trace.root) : null;

  return (
    <div className="relative h-full w-full bg-panel">
      <div ref={containerRef} className="h-full w-full" aria-label="Graf dependensi" />

      {trace && rootSymbol && (
        <div className="absolute left-3 top-3 flex items-center gap-2 rounded-lg border border-line bg-panel/95 px-3 py-2 text-[13px] shadow-sm backdrop-blur">
          <Route className="size-4 text-accent" />
          <span>
            Jejak pemanggilan <b>{symbolLabel(rootSymbol)}</b> — {trace.direction === 'callees' ? 'fungsi yang dipanggil' : 'pemanggil'}, kedalaman {trace.depth}
          </span>
          <select
            className="rounded border border-line bg-panel-2 px-1 py-0.5 text-[12px]"
            value={trace.depth}
            onChange={(e) => s.setTrace({ ...trace, depth: Number(e.target.value) })}
            aria-label="Kedalaman jejak"
          >
            {[1, 2, 3, 4, 5, 6, 8, 10].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <Button onClick={() => s.setTrace({ ...trace, direction: trace.direction === 'callees' ? 'callers' : 'callees' })}>Balik arah</Button>
          <Button onClick={() => s.setTrace(null)} title="Tutup jejak">
            <X className="size-4" />
          </Button>
        </div>
      )}

      {!trace && level === 'module' && (elements.clustered || (filters.clusterMode === 'files' && elements.nodeCount > CLUSTER_THRESHOLD)) && (
        <div className="absolute left-3 top-3 flex max-w-[70%] items-center gap-2 rounded-lg border border-line bg-panel/95 px-3 py-2 text-[12.5px] shadow-sm backdrop-blur">
          <FolderTree className="size-4 shrink-0 text-accent" />
          {elements.clustered && elements.clusterSummary ? (
            <span>
              Ringkasan per folder: <b>{elements.clusterSummary.folders}</b> folder mewakili <b>{elements.clusterSummary.files.toLocaleString('id-ID')}</b> file. Klik ganda folder untuk membukanya.
            </span>
          ) : (
            <span>Menampilkan semua {elements.nodeCount.toLocaleString('id-ID')} file.</span>
          )}
          <Button variant="outline" className="shrink-0 !h-7" onClick={() => s.setFilters({ clusterMode: elements.clustered ? 'files' : 'auto' })}>
            {elements.clustered ? 'Tampilkan semua file' : 'Ringkas per folder'}
          </Button>
        </div>
      )}

      {tooBig && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="max-w-md rounded-xl border border-line bg-panel p-6 text-center shadow-sm">
            <AlertTriangle className="mx-auto mb-2 size-6 text-[#e38a12]" />
            <p className="font-semibold">Graf berisi {elements.nodeCount.toLocaleString('id-ID')} simpul</p>
            <p className="mt-1 text-[13px] text-ink-2">
              Agar tetap mudah dibaca, persempit cakupan dengan breadcrumb folder, pencarian, atau tampilan Pohon/Tabel. Anda tetap dapat menampilkan semuanya (tata letak bisa memakan waktu beberapa detik).
            </p>
            <Button variant="outline" className="mt-4" onClick={() => setForce(true)}>
              Tampilkan semua
            </Button>
          </div>
        </div>
      )}

      {!tooBig && elements.nodeCount === 0 && result && (
        <div className="absolute inset-0 grid place-items-center text-[13px] text-ink-3">Tidak ada simpul yang cocok dengan cakupan dan filter saat ini.</div>
      )}

      {!tooBig && elements.nodeCount > 0 && (
        <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-lg border border-line bg-panel/95 shadow-sm backdrop-blur">
          {[
            { label: 'Perbesar', icon: Plus, factor: 1.25 },
            { label: 'Perkecil', icon: Minus, factor: 0.8 },
          ].map(({ label, icon: Icon, factor }) => (
            <button
              key={label}
              title={label}
              aria-label={label}
              className="grid size-8 place-items-center text-ink-2 hover:bg-panel-2 hover:text-ink [&+button]:border-t [&+button]:border-line"
              onClick={() => {
                const cy = cyRef.current;
                if (!cy) return;
                const level = Math.min(cy.maxZoom(), Math.max(cy.minZoom(), cy.zoom() * factor));
                cy.animate({ zoom: { level, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } } }, { duration: 150 });
              }}
            >
              <Icon className="size-4" />
            </button>
          ))}
        </div>
      )}

      {hover && (
        <div className="pointer-events-none absolute z-10 max-w-sm -translate-x-1/2 -translate-y-full rounded bg-ink px-2 py-1 font-mono text-[11px] text-bg" style={{ left: hover.x, top: hover.y - 14 }}>
          {hover.text}
        </div>
      )}

      {!tooBig && elements.nodeCount > 0 && (
        <div className="absolute bottom-3 left-3 max-w-[60%] rounded-lg border border-line bg-panel/95 px-3 py-2 text-[11px] text-ink-2 backdrop-blur">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {elements.groups.slice(0, 12).map((g) => (
              <span key={g} className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full" style={{ background: GROUP_COLORS[Math.max(0, index!.topFolders.indexOf(g)) % GROUP_COLORS.length] }} />
                {g}
              </span>
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-ink-3">
            <span>
              <span className="inline-block h-0.5 w-4 align-middle" style={{ background: SEVERITY_META.high.color }} /> siklus
            </span>
            {level === 'module' ? (
              <>
                <span>
                  <span className="inline-block h-0.5 w-4 align-middle" style={{ background: SEVERITY_META.medium.color }} /> melanggar aturan
                </span>
                <span>┄ import type</span>
                <span>··· import dinamis</span>
                <span>
                  <span className="inline-block size-2.5 rounded-full border-2 border-accent align-middle" /> titik masuk
                </span>
              </>
            ) : (
              <>
                <span>┄ referensi (callback)</span>
                <span>■ kelas ● fungsi ◆ arrow fn</span>
              </>
            )}
            <span>ukuran = jumlah pengguna</span>
            <span>klik ganda = buka</span>
            <span>scroll = geser · ⌘/Ctrl + scroll = zoom</span>
          </div>
        </div>
      )}
    </div>
  );
}
