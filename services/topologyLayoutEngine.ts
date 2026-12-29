import {
  TopologyEdge,
  TopologyEdgeRelation,
  TopologyGraphPayload,
  TopologyLinkOrigin,
  TopologyNode,
} from '../types';

export type TopologyLayoutMode = 'hierarchical' | 'cluster' | 'radial';
export type TopologyTheme = 'dark' | 'gray' | 'white' | 'beige';

export interface Point2D {
  x: number;
  y: number;
}

export interface TopologyClusterBox {
  id: string;
  title: string;
  subtitle: string;
  kind: 'gateway' | 'switch' | 'vlan' | 'subnet' | 'tier';
  x: number;
  y: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
  nodeIps: string[];
  nodeCount: number;
  threatCount: number;
  avgLatencyMs?: number;
  collapsed: boolean;
}

export interface TopologyComputedLayout {
  mode: TopologyLayoutMode;
  posMap: Map<string, Point2D>;
  hiddenNodeIps: Set<string>;
  nodeToClusterId: Map<string, string>;
  collapsedChildCounts: Map<string, number>;
  collapsibleParentIps: Set<string>;
  clusters: TopologyClusterBox[];
  radialCenter?: Point2D;
  radialRingRadii?: number[];
  maxHopDepth: number;
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

export interface TopologyPathHop {
  node: TopologyNode;
  incomingEdge?: TopologyEdge;
}

export interface TopologyPathTrace {
  hops: TopologyPathHop[];
  parent: TopologyNode | null;
  children: TopologyNode[];
  siblingsCount: number;
}

export interface LatencyHeatStyle {
  tier: 'fast' | 'normal' | 'elevated' | 'slow' | 'unknown';
  color: string;
  strokeWidth: number;
  label: string;
  badgeTextKo: string;
  badgeTextEn: string;
}

export function getLatencyHeatStyle(
  ms: number | undefined,
  isLight: boolean
): LatencyHeatStyle {
  if (ms === undefined || ms <= 0 || !Number.isFinite(ms)) {
    return {
      tier: 'unknown',
      color: isLight ? '#94a3b8' : '#475569',
      strokeWidth: 1.5,
      label: '—',
      badgeTextKo: '측정 없음',
      badgeTextEn: 'No RTT',
    };
  }
  if (ms < 15) {
    return {
      tier: 'fast',
      color: '#10b981',
      strokeWidth: 2.2,
      label: `${ms}ms`,
      badgeTextKo: '쾌적 (<15ms)',
      badgeTextEn: 'Nominal (<15ms)',
    };
  }
  if (ms < 60) {
    return {
      tier: 'normal',
      color: '#0ea5e9',
      strokeWidth: 2.5,
      label: `${ms}ms`,
      badgeTextKo: '보통 (15–59ms)',
      badgeTextEn: 'Normal (15–59ms)',
    };
  }
  if (ms < 150) {
    return {
      tier: 'elevated',
      color: '#f59e0b',
      strokeWidth: 3.0,
      label: `${ms}ms`,
      badgeTextKo: '지연 (60–149ms)',
      badgeTextEn: 'Elevated (60–149ms)',
    };
  }
  return {
    tier: 'slow',
    color: '#f43f5e',
    strokeWidth: 3.6,
    label: `${ms}ms`,
    badgeTextKo: '병목 (150ms+)',
    badgeTextEn: 'Bottleneck (150ms+)',
  };
}

export function getEdgeStrokeStyle(
  relation: TopologyEdgeRelation,
  isLight: boolean,
  targetLatencyMs?: number,
  heatmapEnabled?: boolean,
  linkOrigin?: TopologyLinkOrigin
): { stroke: string; strokeWidth: number; dash?: string; baseOpacity: number } {
  if (heatmapEnabled && typeof targetLatencyMs === 'number' && targetLatencyMs >= 0) {
    const heat = getLatencyHeatStyle(targetLatencyMs, isLight);
    const dash =
      relation === 'switch_uplink' || relation === 'switch_to_switch'
        ? '6 4'
        : linkOrigin === 'unmanaged_hub'
        ? '4 3'
        : relation === 'virtual_host_link'
        ? '3 3'
        : relation === 'proxy_arp_alias'
        ? '5 4'
        : relation === 'soft_trust_link'
        ? '4 3'
        : undefined;
    return {
      stroke: heat.color,
      strokeWidth: heat.strokeWidth,
      dash,
      baseOpacity: 0.85,
    };
  }

  if (linkOrigin === 'unmanaged_hub' && relation === 'physical_port') {
    return { stroke: '#f59e0b', strokeWidth: 2.0, dash: '4 3', baseOpacity: 0.9 };
  }

  switch (relation) {
    case 'switch_to_switch':
      return { stroke: '#06b6d4', strokeWidth: 2.6, baseOpacity: 0.94 };
    case 'physical_port':
      return { stroke: '#06b6d4', strokeWidth: 2.0, baseOpacity: 0.88 };
    case 'switch_uplink':
      return { stroke: '#10b981', strokeWidth: 2.3, dash: '6 4', baseOpacity: 0.9 };
    case 'l3_next_hop':
      return { stroke: '#10b981', strokeWidth: 2.1, baseOpacity: 0.86 };
    case 'virtual_host_link':
      return { stroke: '#818cf8', strokeWidth: 1.8, dash: '3 3', baseOpacity: 0.88 };
    case 'proxy_arp_alias':
      return { stroke: '#0ea5e9', strokeWidth: 2.0, dash: '5 4', baseOpacity: 0.85 };
    case 'conflict_alert':
      return { stroke: '#f43f5e', strokeWidth: 2.7, baseOpacity: 0.95 };
    case 'soft_trust_link':
      return { stroke: '#f59e0b', strokeWidth: 2.0, dash: '4 3', baseOpacity: 0.88 };
    case 'intruder_link':
      return { stroke: '#a855f7', strokeWidth: 2.4, baseOpacity: 0.95 };
    case 'trace_hop':
      return { stroke: '#0ea5e9', strokeWidth: 2.7, baseOpacity: 0.98 };
    default:
      return {
        stroke: isLight ? '#94a3b8' : '#475569',
        strokeWidth: 1.6,
        baseOpacity: 0.58,
      };
  }
}

export function computeUplinkHighlightSet(
  targetIp: string | null,
  graph: TopologyGraphPayload
): { nodeIds: Set<string>; edgeIds: Set<string> } | null {
  if (!targetIp) return null;
  const nodeExists = graph.nodes.some((n) => n.ip === targetIp);
  if (!nodeExists) return null;

  const nodeIds = new Set<string>([targetIp]);
  const edgeIds = new Set<string>();

  const incomingByTo = new Map<string, TopologyEdge[]>();
  const outgoingByFrom = new Map<string, TopologyEdge[]>();
  graph.edges.forEach((e) => {
    const inList = incomingByTo.get(e.toIp) || [];
    inList.push(e);
    incomingByTo.set(e.toIp, inList);

    const outList = outgoingByFrom.get(e.fromIp) || [];
    outList.push(e);
    outgoingByFrom.set(e.fromIp, outList);
  });

  const upQueue = [targetIp];
  const visitedUp = new Set<string>([targetIp]);
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!;
    const parents = incomingByTo.get(cur) || [];
    parents.forEach((edge) => {
      edgeIds.add(edge.id);
      nodeIds.add(edge.fromIp);
      if (!visitedUp.has(edge.fromIp)) {
        visitedUp.add(edge.fromIp);
        upQueue.push(edge.fromIp);
      }
    });
  }

  const children = outgoingByFrom.get(targetIp) || [];
  children.forEach((edge) => {
    edgeIds.add(edge.id);
    nodeIds.add(edge.toIp);
  });

  return { nodeIds, edgeIds };
}

export function traceRootPath(
  targetIp: string | null,
  graph: TopologyGraphPayload
): TopologyPathTrace | null {
  if (!targetIp) return null;
  const nodeByIp = new Map(graph.nodes.map((n) => [n.ip, n]));
  const targetNode = nodeByIp.get(targetIp);
  if (!targetNode) return null;

  const incomingByTo = new Map<string, TopologyEdge>();
  const childrenByFrom = new Map<string, TopologyNode[]>();

  graph.edges.forEach((e) => {
    if (!incomingByTo.has(e.toIp)) {
      incomingByTo.set(e.toIp, e);
    }
    const child = nodeByIp.get(e.toIp);
    if (child && e.fromIp !== e.toIp) {
      const list = childrenByFrom.get(e.fromIp) || [];
      if (!list.some((x) => x.ip === child.ip)) {
        list.push(child);
        childrenByFrom.set(e.fromIp, list);
      }
    }
  });

  const reversedHops: TopologyPathHop[] = [];
  const seen = new Set<string>();
  let cur: TopologyNode | undefined = targetNode;
  while (cur && !seen.has(cur.ip)) {
    seen.add(cur.ip);
    const inEdge = incomingByTo.get(cur.ip);
    reversedHops.push({ node: cur, incomingEdge: inEdge });
    const nextParentIp: string | undefined = inEdge?.fromIp || cur.parentIp;
    cur = nextParentIp ? nodeByIp.get(nextParentIp) : undefined;
  }

  const hops = reversedHops.reverse();
  const parentIp = incomingByTo.get(targetIp)?.fromIp || targetNode.parentIp;
  const parent = parentIp ? nodeByIp.get(parentIp) || null : null;
  const children = childrenByFrom.get(targetIp) || [];
  const siblingsCount = parent ? Math.max(0, (childrenByFrom.get(parent.ip)?.length || 1) - 1) : 0;

  return { hops, parent, children, siblingsCount };
}

export function computeDefaultCollapsedParents(
  graph: TopologyGraphPayload,
  threshold = 16
): Set<string> {
  const collapsed = new Set<string>();
  if (graph.nodes.length <= 24) return collapsed;

  const childrenMap = new Map<string, number>();
  graph.edges.forEach((e) => {
    childrenMap.set(e.fromIp, (childrenMap.get(e.fromIp) || 0) + 1);
  });

  graph.nodes.forEach((n) => {
    // Only auto-collapse Tier 1+ hubs (switches, segment routers, hypervisors) so the root gateway never hides the entire map
    if (n.ip !== graph.gatewayIp && (childrenMap.get(n.ip) || 0) >= threshold) {
      collapsed.add(n.ip);
    }
  });
  return collapsed;
}

function finalizeBounds(
  posMap: Map<string, Point2D>,
  clusters: TopologyClusterBox[],
  hiddenNodeIps: Set<string>,
  radialCenter?: Point2D,
  radialRingRadii?: number[]
): TopologyComputedLayout['bounds'] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  posMap.forEach((pt, ip) => {
    if (hiddenNodeIps.has(ip)) return;
    if (pt.x - 64 < minX) minX = pt.x - 64;
    if (pt.y - 48 < minY) minY = pt.y - 48;
    if (pt.x + 64 > maxX) maxX = pt.x + 64;
    if (pt.y + 56 > maxY) maxY = pt.y + 56;
  });

  clusters.forEach((c) => {
    if (c.x - 18 < minX) minX = c.x - 18;
    if (c.y - 18 < minY) minY = c.y - 18;
    if (c.x + c.width + 18 > maxX) maxX = c.x + c.width + 18;
    if (c.y + c.height + 18 > maxY) maxY = c.y + c.height + 18;
  });

  if (radialCenter && radialRingRadii && radialRingRadii.length > 0) {
    const outerR = radialRingRadii[radialRingRadii.length - 1] + 64;
    minX = Math.min(minX, radialCenter.x - outerR);
    minY = Math.min(minY, radialCenter.y - outerR);
    maxX = Math.max(maxX, radialCenter.x + outerR);
    maxY = Math.max(maxY, radialCenter.y + outerR);
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 960, maxY: 480, width: 960, height: 480 };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(320, maxX - minX),
    height: Math.max(240, maxY - minY),
  };
}

function buildClusterGroups(
  nodes: TopologyNode[],
  isKo: boolean
): Array<{
  id: string;
  title: string;
  subtitle: string;
  kind: TopologyClusterBox['kind'];
  nodes: TopologyNode[];
}> {
  const gatewayNodes = nodes.filter((n) => n.tier === 'gateway');
  const restNodes = nodes.filter((n) => n.tier !== 'gateway');

  const groups: Array<{
    id: string;
    title: string;
    subtitle: string;
    kind: TopologyClusterBox['kind'];
    nodes: TopologyNode[];
  }> = [];

  if (gatewayNodes.length > 0) {
    groups.push({
      id: 'cluster:gateway',
      title: isKo ? '코어 게이트웨이' : 'Core Gateway',
      subtitle: 'Tier 1 · L3 Edge',
      kind: 'gateway',
      nodes: gatewayNodes,
    });
  }

  const hasSwitches = restNodes.some((n) => n.isSwitch || Boolean(n.switchIp));
  const distinctSubnets = new Set(
    restNodes
      .filter((n) => !n.isUnmanagedHub && !n.ip.startsWith('lldp:'))
      .map((n) => n.ip.split('.').slice(0, 3).join('.'))
  );
  const distinctVlans = new Set(
    restNodes
      .map((n) => (n.vlanId ? `V${n.vlanId}` : n.vlanTag || ''))
      .filter(Boolean)
  );

  if (hasSwitches) {
    const bySwitch = new Map<string, TopologyNode[]>();
    const unmapped: TopologyNode[] = [];
    const switchMeta = new Map<string, TopologyNode>();

    restNodes.forEach((n) => {
      if (n.isSwitch) {
        switchMeta.set(n.ip, n);
        const list = bySwitch.get(n.ip) || [];
        list.unshift(n);
        bySwitch.set(n.ip, list);
      } else if (n.switchIp) {
        const list = bySwitch.get(n.switchIp) || [];
        list.push(n);
        bySwitch.set(n.switchIp, list);
      } else {
        unmapped.push(n);
      }
    });

    bySwitch.forEach((list, swIp) => {
      const swNode = switchMeta.get(swIp);
      const swLabel = swNode?.label || list.find((x) => x.switchName)?.switchName || swIp;
      groups.push({
        id: `cluster:sw:${swIp}`,
        title: swLabel,
        subtitle: `L2 Switch · ${swIp}`,
        kind: 'switch',
        nodes: list,
      });
    });

    if (unmapped.length > 0) {
      groups.push({
        id: 'cluster:unmapped',
        title: isKo ? '직결 L3 / 미매핑 호스트' : 'Direct L3 / Unmapped',
        subtitle: `${unmapped.length} nodes`,
        kind: 'tier',
        nodes: unmapped,
      });
    }
    return groups;
  }

  if (distinctVlans.size > 1) {
    const byVlan = new Map<string, TopologyNode[]>();
    restNodes.forEach((n) => {
      const key = n.vlanId ? `VLAN ${n.vlanId}` : n.vlanTag || (isKo ? '기본 망' : 'Default LAN');
      const list = byVlan.get(key) || [];
      list.push(n);
      byVlan.set(key, list);
    });
    byVlan.forEach((list, vlanName) => {
      groups.push({
        id: `cluster:vlan:${vlanName}`,
        title: vlanName,
        subtitle: isKo ? 'VLAN 세그먼트' : 'VLAN Segment',
        kind: 'vlan',
        nodes: list,
      });
    });
    return groups;
  }

  if (distinctSubnets.size > 1) {
    const bySubnet = new Map<string, TopologyNode[]>();
    restNodes.forEach((n) => {
      const sub = n.ip.split('.').slice(0, 3).join('.');
      const list = bySubnet.get(sub) || [];
      list.push(n);
      bySubnet.set(sub, list);
    });
    bySubnet.forEach((list, sub) => {
      groups.push({
        id: `cluster:sub:${sub}`,
        title: `${sub}.0/24`,
        subtitle: isKo ? '서브넷 블록' : 'Subnet Block',
        kind: 'subnet',
        nodes: list,
      });
    });
    return groups;
  }

  const infraNodes = restNodes.filter((n) => n.tier === 'infra');
  const vmNodes = restNodes.filter((n) => n.tier === 'vm');
  const endpointNodes = restNodes.filter((n) => n.tier === 'endpoint');

  if (infraNodes.length > 0) {
    groups.push({
      id: 'cluster:infra',
      title: isKo ? '인프라 · 서버 · Proxy-ARP' : 'Infra · Servers · Proxy-ARP',
      subtitle: 'Tier 2 Infrastructure',
      kind: 'tier',
      nodes: infraNodes,
    });
  }
  if (vmNodes.length > 0) {
    groups.push({
      id: 'cluster:vm',
      title: isKo ? '가상화 · 컨테이너 (VM)' : 'Virtualization & Containers',
      subtitle: 'Virtual NIC / LAA-VM',
      kind: 'tier',
      nodes: vmNodes,
    });
  }

  if (endpointNodes.length > 0) {
    if (endpointNodes.length <= 28) {
      groups.push({
        id: 'cluster:endpoints',
        title: isKo ? '단말 워크스테이션 · IoT' : 'Endpoints & Workstations',
        subtitle: 'Tier 3 Hosts',
        kind: 'tier',
        nodes: endpointNodes,
      });
    } else {
      const buckets: Array<{ id: string; label: string; list: TopologyNode[] }> = [
        { id: '0-63', label: '.1 – .63', list: [] },
        { id: '64-127', label: '.64 – .127', list: [] },
        { id: '128-191', label: '.128 – .191', list: [] },
        { id: '192-255', label: '.192 – .254', list: [] },
      ];
      endpointNodes.forEach((n) => {
        const lastOctet = Number(n.ip.split('.')[3] || 0);
        const idx = Math.min(3, Math.floor(lastOctet / 64));
        buckets[idx].list.push(n);
      });
      buckets.forEach((b) => {
        if (b.list.length > 0) {
          groups.push({
            id: `cluster:ep:${b.id}`,
            title: isKo ? `단말 대역 (${b.label})` : `Endpoints (${b.label})`,
            subtitle: 'IP Range Segment',
            kind: 'subnet',
            nodes: b.list,
          });
        }
      });
    }
  }

  return groups;
}

interface TreeStructure {
  roots: string[];
  childrenByIp: Map<string, string[]>;
  nodeByIp: Map<string, TopologyNode>;
  maxDepth: number;
}

function buildFilteredTree(
  nodes: TopologyNode[],
  edges: TopologyEdge[],
  gatewayIp: string
): TreeStructure {
  const nodeByIp = new Map(nodes.map((n) => [n.ip, n]));
  const childrenByIp = new Map<string, string[]>();
  const parentOf = new Map<string, string>();

  // 1. Respect explicit acyclic parentIp if present in filtered set
  nodes.forEach((n) => {
    if (n.parentIp && n.parentIp !== n.ip && nodeByIp.has(n.parentIp)) {
      parentOf.set(n.ip, n.parentIp);
    }
  });

  // 2. Fallback from edges if parentIp missing (e.g., after filtering)
  edges.forEach((e) => {
    if (e.fromIp !== e.toIp && nodeByIp.has(e.fromIp) && nodeByIp.has(e.toIp)) {
      if (!parentOf.has(e.toIp)) {
        parentOf.set(e.toIp, e.fromIp);
      }
    }
  });

  // Break any accidental cycles safely
  const rootIp =
    (gatewayIp && nodeByIp.has(gatewayIp) ? gatewayIp : undefined) ||
    nodes.find((n) => n.tier === 'gateway')?.ip;

  if (rootIp) {
    parentOf.delete(rootIp);
  }

  parentOf.forEach((p, child) => {
    // Cycle check upward
    const seen = new Set<string>([child]);
    let cur: string | undefined = p;
    let cyclic = false;
    while (cur) {
      if (seen.has(cur)) {
        cyclic = true;
        break;
      }
      seen.add(cur);
      cur = parentOf.get(cur);
    }
    if (!cyclic) {
      const list = childrenByIp.get(p) || [];
      list.push(child);
      childrenByIp.set(p, list);
    } else if (rootIp && child !== rootIp) {
      const list = childrenByIp.get(rootIp) || [];
      list.push(child);
      childrenByIp.set(rootIp, list);
    }
  });

  // Any node without a parent (other than rootIp) attaches under rootIp or becomes a root
  const roots: string[] = [];
  if (rootIp) roots.push(rootIp);
  nodes.forEach((n) => {
    if (n.ip === rootIp) return;
    if (!parentOf.has(n.ip)) {
      if (rootIp) {
        const list = childrenByIp.get(rootIp) || [];
        list.push(n.ip);
        childrenByIp.set(rootIp, list);
      } else {
        roots.push(n.ip);
      }
    }
  });

  // Sort children: branch hubs (with sub-children or switches/infra) first on outer/inner balance, then by IP
  childrenByIp.forEach((list, parentIp) => {
    list.sort((a, b) => {
      const aHasKids = (childrenByIp.get(a)?.length || 0) > 0 ? 0 : 1;
      const bHasKids = (childrenByIp.get(b)?.length || 0) > 0 ? 0 : 1;
      if (aHasKids !== bHasKids) return aHasKids - bHasKids;
      const na = nodeByIp.get(a);
      const nb = nodeByIp.get(b);
      const ta = na?.isSwitch ? 0 : na?.tier === 'infra' ? 1 : na?.tier === 'endpoint' ? 2 : 3;
      const tb = nb?.isSwitch ? 0 : nb?.tier === 'infra' ? 1 : nb?.tier === 'endpoint' ? 2 : 3;
      if (ta !== tb) return ta - tb;
      return a.localeCompare(b, undefined, { numeric: true });
    });
    childrenByIp.set(parentIp, list);
  });

  // Compute maxDepth via BFS
  let maxDepth = 0;
  const q: Array<{ ip: string; depth: number }> = roots.map((r) => ({ ip: r, depth: 0 }));
  const visited = new Set<string>(roots);
  while (q.length > 0) {
    const item = q.shift()!;
    maxDepth = Math.max(maxDepth, item.depth);
    (childrenByIp.get(item.ip) || []).forEach((c) => {
      if (!visited.has(c)) {
        visited.add(c);
        q.push({ ip: c, depth: item.depth + 1 });
      }
    });
  }

  return { roots, childrenByIp, nodeByIp, maxDepth };
}

function collectDescendants(ip: string, childrenByIp: Map<string, string[]>, out: Set<string>): number {
  const kids = childrenByIp.get(ip) || [];
  let count = 0;
  kids.forEach((k) => {
    if (!out.has(k)) {
      out.add(k);
      count += 1 + collectDescendants(k, childrenByIp, out);
    }
  });
  return count;
}

export function computeTopologyLayout(params: {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  gatewayIp: string;
  mode: TopologyLayoutMode;
  customPositions: Record<string, Point2D>;
  collapsedClusters: Set<string>;
  collapsedParents?: Set<string>;
  isKo: boolean;
}): TopologyComputedLayout {
  const {
    nodes,
    edges,
    gatewayIp,
    mode,
    customPositions,
    collapsedClusters,
    collapsedParents = new Set<string>(),
    isKo,
  } = params;
  const posMap = new Map<string, Point2D>();
  const hiddenNodeIps = new Set<string>();
  const nodeToClusterId = new Map<string, string>();
  const collapsedChildCounts = new Map<string, number>();
  const collapsibleParentIps = new Set<string>();
  const clusters: TopologyClusterBox[] = [];

  if (nodes.length === 0) {
    return {
      mode,
      posMap,
      hiddenNodeIps,
      nodeToClusterId,
      collapsedChildCounts,
      collapsibleParentIps,
      clusters,
      maxHopDepth: 0,
      bounds: { minX: 0, minY: 0, maxX: 960, maxY: 420, width: 960, height: 420 },
    };
  }

  const tree = buildFilteredTree(nodes, edges, gatewayIp);

  // Record which nodes are collapsible parents & mark collapsed descendants for hierarchical/radial
  tree.childrenByIp.forEach((kids, parentIp) => {
    if (kids.length > 0) {
      collapsibleParentIps.add(parentIp);
      if (mode !== 'cluster' && collapsedParents.has(parentIp)) {
        const desc = new Set<string>();
        const total = collectDescendants(parentIp, tree.childrenByIp, desc);
        collapsedChildCounts.set(parentIp, total);
        desc.forEach((d) => hiddenNodeIps.add(d));
      }
    }
  });

  if (mode === 'hierarchical') {
    const NODE_STEP_X = 104;
    const LEAF_ROW_COLS = 6;
    const LEAF_ROW_STEP_Y = 82;
    const LEVEL_GAP_Y = 128;
    const SUBTREE_GAP_X = 44;

    const subtreeWidthCache = new Map<string, number>();
    const subtreeHeightCache = new Map<string, number>();

    const measureSubtree = (ip: string): { width: number; height: number } => {
      if (subtreeWidthCache.has(ip)) {
        return {
          width: subtreeWidthCache.get(ip)!,
          height: subtreeHeightCache.get(ip)!,
        };
      }
      const allKids = collapsedParents.has(ip) ? [] : tree.childrenByIp.get(ip) || [];
      if (allKids.length === 0) {
        subtreeWidthCache.set(ip, NODE_STEP_X);
        subtreeHeightCache.set(ip, 64);
        return { width: NODE_STEP_X, height: 64 };
      }

      const branchKids = allKids.filter(
        (k) => (tree.childrenByIp.get(k)?.length || 0) > 0
      );
      const leafKids = allKids.filter((k) => !branchKids.includes(k));

      let totalWidth = 0;
      let maxChildH = 0;

      if (branchKids.length > 0) {
        branchKids.forEach((bk, idx) => {
          const m = measureSubtree(bk);
          totalWidth += m.width + (idx > 0 ? SUBTREE_GAP_X : 0);
          maxChildH = Math.max(maxChildH, m.height);
        });
      }

      if (leafKids.length > 0) {
        const cols = Math.min(LEAF_ROW_COLS, leafKids.length);
        const rows = Math.ceil(leafKids.length / cols);
        const leafBlockW = Math.max(NODE_STEP_X, cols * NODE_STEP_X);
        const leafBlockH = rows * LEAF_ROW_STEP_Y;
        totalWidth += (branchKids.length > 0 ? SUBTREE_GAP_X : 0) + leafBlockW;
        maxChildH = Math.max(maxChildH, leafBlockH);
      }

      const finalW = Math.max(NODE_STEP_X, totalWidth);
      const finalH = LEVEL_GAP_Y + maxChildH;
      subtreeWidthCache.set(ip, finalW);
      subtreeHeightCache.set(ip, finalH);
      return { width: finalW, height: finalH };
    };

    const placeSubtree = (ip: string, leftX: number, topY: number) => {
      const subW = measureSubtree(ip).width;
      const centerX = leftX + subW / 2;
      posMap.set(ip, { x: centerX, y: topY });

      const allKids = collapsedParents.has(ip) ? [] : tree.childrenByIp.get(ip) || [];
      if (allKids.length === 0) return;

      const branchKids = allKids.filter(
        (k) => (tree.childrenByIp.get(k)?.length || 0) > 0
      );
      const leafKids = allKids.filter((k) => !branchKids.includes(k));

      const leafBlockW =
        leafKids.length > 0
          ? Math.max(NODE_STEP_X, Math.min(LEAF_ROW_COLS, leafKids.length) * NODE_STEP_X)
          : 0;

      let contentW = 0;
      branchKids.forEach((bk, i) => {
        contentW += measureSubtree(bk).width + (i > 0 ? SUBTREE_GAP_X : 0);
      });
      if (leafKids.length > 0) {
        contentW += (branchKids.length > 0 ? SUBTREE_GAP_X : 0) + leafBlockW;
      }

      let cursorX = centerX - contentW / 2;
      const childTopY = topY + LEVEL_GAP_Y;

      // Interleave: place branch subtrees and compact leaf grid cleanly
      branchKids.forEach((bk, idx) => {
        const bw = measureSubtree(bk).width;
        placeSubtree(bk, cursorX, childTopY);
        cursorX += bw + (idx < branchKids.length - 1 || leafKids.length > 0 ? SUBTREE_GAP_X : 0);
      });

      if (leafKids.length > 0) {
        const cols = Math.min(LEAF_ROW_COLS, leafKids.length);
        leafKids.forEach((lk, idx) => {
          const row = Math.floor(idx / cols);
          const col = idx % cols;
          const itemsInRow = Math.min(cols, leafKids.length - row * cols);
          const rowW = (itemsInRow - 1) * NODE_STEP_X;
          const rowStartX = cursorX + leafBlockW / 2 - rowW / 2;
          const staggerY = itemsInRow > 4 && col % 2 === 1 ? 12 : 0;
          posMap.set(lk, {
            x: rowStartX + col * NODE_STEP_X,
            y: childTopY + row * LEAF_ROW_STEP_Y + staggerY,
          });
        });
      }
    };

    let rootCursorX = 80;
    tree.roots.forEach((rIp, idx) => {
      const m = measureSubtree(rIp);
      placeSubtree(rIp, rootCursorX, 76);
      rootCursorX += m.width + (idx < tree.roots.length - 1 ? 72 : 0);
    });
  } else if (mode === 'cluster') {
    const groups = buildClusterGroups(nodes, isKo);
    const gatewayGroup = groups.find((g) => g.kind === 'gateway');
    const childGroups = groups.filter((g) => g.kind !== 'gateway');

    const cellW = 104;
    const cellH = 84;
    const boxPadX = 24;
    const headerH = 44;
    const boxPadBottom = 20;
    const gapX = 36;
    const gapY = 44;

    interface MeasuredBox {
      group: (typeof groups)[number];
      collapsed: boolean;
      width: number;
      height: number;
      cols: number;
    }

    const measuredChildren: MeasuredBox[] = childGroups.map((g) => {
      const collapsed = collapsedClusters.has(g.id);
      if (collapsed) {
        return {
          group: g,
          collapsed: true,
          width: 248,
          height: 82,
          cols: 1,
        };
      }
      const cols = Math.max(2, Math.min(6, Math.ceil(Math.sqrt(g.nodes.length * 1.4))));
      const rows = Math.max(1, Math.ceil(g.nodes.length / cols));
      return {
        group: g,
        collapsed: false,
        width: Math.max(240, cols * cellW + boxPadX * 2),
        height: headerH + rows * cellH + boxPadBottom,
        cols,
      };
    });

    const maxRowWidth = Math.max(1060, Math.min(1600, measuredChildren.length * 290));
    const boxRows: MeasuredBox[][] = [];
    let currentRow: MeasuredBox[] = [];
    let currentW = 0;

    measuredChildren.forEach((mb) => {
      if (currentRow.length > 0 && currentW + gapX + mb.width > maxRowWidth) {
        boxRows.push(currentRow);
        currentRow = [mb];
        currentW = mb.width;
      } else {
        currentW += (currentRow.length > 0 ? gapX : 0) + mb.width;
        currentRow.push(mb);
      }
    });
    if (currentRow.length > 0) boxRows.push(currentRow);

    const widestRow = boxRows.reduce(
      (max, r) => Math.max(max, r.reduce((s, b, i) => s + b.width + (i > 0 ? gapX : 0), 0)),
      640
    );
    const centerAxisX = widestRow / 2 + 40;

    let curY = 40;

    if (gatewayGroup) {
      const gwWidth = Math.max(260, gatewayGroup.nodes.length * 120 + 60);
      const gwHeight = 116;
      const gwX = centerAxisX - gwWidth / 2;
      const gwY = curY;

      const gwThreats = gatewayGroup.nodes.filter(
        (n) => n.riskState === 'conflict' || n.riskState === 'intruder'
      ).length;
      const gwRtts = gatewayGroup.nodes
        .map((n) => n.latencyMs)
        .filter((v): v is number => v !== undefined && v > 0);
      const gwAvg =
        gwRtts.length > 0
          ? Math.round(gwRtts.reduce((a, b) => a + b, 0) / gwRtts.length)
          : undefined;

      clusters.push({
        id: gatewayGroup.id,
        title: gatewayGroup.title,
        subtitle: gatewayGroup.subtitle,
        kind: 'gateway',
        x: gwX,
        y: gwY,
        width: gwWidth,
        height: gwHeight,
        anchorX: gwX + gwWidth / 2,
        anchorY: gwY + gwHeight / 2,
        nodeIps: gatewayGroup.nodes.map((n) => n.ip),
        nodeCount: gatewayGroup.nodes.length,
        threatCount: gwThreats,
        avgLatencyMs: gwAvg,
        collapsed: false,
      });

      gatewayGroup.nodes.forEach((n, idx) => {
        nodeToClusterId.set(n.ip, gatewayGroup.id);
        const step = gwWidth / (gatewayGroup.nodes.length + 1);
        posMap.set(n.ip, {
          x: gwX + step * (idx + 1),
          y: gwY + 72,
        });
      });

      curY += gwHeight + 76;
    }

    boxRows.forEach((row) => {
      const rowW = row.reduce((s, b, i) => s + b.width + (i > 0 ? gapX : 0), 0);
      const rowMaxH = row.reduce((m, b) => Math.max(m, b.height), 0);
      let boxX = centerAxisX - rowW / 2;

      row.forEach((mb) => {
        const { group, collapsed, width, height, cols } = mb;
        const threats = group.nodes.filter(
          (n) => n.riskState === 'conflict' || n.riskState === 'intruder'
        ).length;
        const rtts = group.nodes
          .map((n) => n.latencyMs)
          .filter((v): v is number => v !== undefined && v > 0);
        const avgLatencyMs =
          rtts.length > 0
            ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length)
            : undefined;

        const anchorX = boxX + width / 2;
        const anchorY = curY + height / 2;

        clusters.push({
          id: group.id,
          title: group.title,
          subtitle: group.subtitle,
          kind: group.kind,
          x: boxX,
          y: curY,
          width,
          height,
          anchorX,
          anchorY,
          nodeIps: group.nodes.map((n) => n.ip),
          nodeCount: group.nodes.length,
          threatCount: threats,
          avgLatencyMs,
          collapsed,
        });

        group.nodes.forEach((n, idx) => {
          nodeToClusterId.set(n.ip, group.id);
          if (collapsed) {
            hiddenNodeIps.add(n.ip);
            posMap.set(n.ip, { x: anchorX, y: anchorY });
          } else {
            const col = idx % cols;
            const rowIdx = Math.floor(idx / cols);
            const itemsInThisRow = Math.min(cols, group.nodes.length - rowIdx * cols);
            const rowInnerW = itemsInThisRow * cellW;
            const rowStartX = boxX + (width - rowInnerW) / 2 + cellW / 2;
            posMap.set(n.ip, {
              x: rowStartX + col * cellW,
              y: curY + headerH + rowIdx * cellH + cellH / 2 - 4,
            });
          }
        });

        boxX += width + gapX;
      });

      curY += rowMaxH + gapY;
    });
  } else {
    // Subtree-wedge radial concentric layout based on real hop depth
    const cx = 560;
    const cy = 460;
    const weightCache = new Map<string, number>();

    const getVisibleWeight = (ip: string): number => {
      if (weightCache.has(ip)) return weightCache.get(ip)!;
      if (hiddenNodeIps.has(ip)) {
        weightCache.set(ip, 0);
        return 0;
      }
      const kids = collapsedParents.has(ip)
        ? []
        : (tree.childrenByIp.get(ip) || []).filter((k) => !hiddenNodeIps.has(k));
      if (kids.length === 0) {
        weightCache.set(ip, 1);
        return 1;
      }
      const sum = kids.reduce((acc, k) => acc + Math.max(1, getVisibleWeight(k)), 0);
      weightCache.set(ip, Math.max(1, sum));
      return Math.max(1, sum);
    };

    const ringSpacing = nodes.length > 48 ? 148 : 168;
    const usedDepths = new Set<number>();

    const placeRadialSubtree = (
      ip: string,
      depth: number,
      startAngle: number,
      endAngle: number
    ) => {
      if (hiddenNodeIps.has(ip)) return;
      if (depth === 0 && tree.roots.length === 1) {
        posMap.set(ip, { x: cx, y: cy });
      } else {
        const radius = Math.max(85, depth * ringSpacing);
        usedDepths.add(radius);
        const midAng = (startAngle + endAngle) / 2;
        posMap.set(ip, {
          x: cx + Math.cos(midAng) * radius,
          y: cy + Math.sin(midAng) * radius,
        });
      }

      if (collapsedParents.has(ip)) return;
      const kids = (tree.childrenByIp.get(ip) || []).filter((k) => !hiddenNodeIps.has(k));
      if (kids.length === 0) return;

      const totalW = kids.reduce((acc, k) => acc + Math.max(1, getVisibleWeight(k)), 0);
      let cursorAng = startAngle;
      kids.forEach((k) => {
        const w = Math.max(1, getVisibleWeight(k));
        const span = ((endAngle - startAngle) * w) / Math.max(1, totalW);
        placeRadialSubtree(k, depth + 1, cursorAng, cursorAng + span);
        cursorAng += span;
      });
    };

    const totalRootW = tree.roots.reduce((acc, r) => acc + Math.max(1, getVisibleWeight(r)), 0);
    let rootAng = -Math.PI / 2;
    tree.roots.forEach((r) => {
      const w = Math.max(1, getVisibleWeight(r));
      const span = (Math.PI * 2 * w) / Math.max(1, totalRootW);
      placeRadialSubtree(r, 0, rootAng, rootAng + span);
      rootAng += span;
    });

    const radialRingRadii = Array.from(usedDepths).sort((a, b) => a - b);

    Object.entries(customPositions).forEach(([ip, pt]) => {
      if (posMap.has(ip) && !hiddenNodeIps.has(ip)) {
        posMap.set(ip, pt);
      }
    });

    return {
      mode,
      posMap,
      hiddenNodeIps,
      nodeToClusterId,
      collapsedChildCounts,
      collapsibleParentIps,
      clusters,
      radialCenter: { x: cx, y: cy },
      radialRingRadii,
      maxHopDepth: tree.maxDepth,
      bounds: finalizeBounds(posMap, clusters, hiddenNodeIps, { x: cx, y: cy }, radialRingRadii),
    };
  }

  Object.entries(customPositions).forEach(([ip, pt]) => {
    if (posMap.has(ip) && !hiddenNodeIps.has(ip)) {
      posMap.set(ip, pt);
    }
  });

  return {
    mode,
    posMap,
    hiddenNodeIps,
    nodeToClusterId,
    collapsedChildCounts,
    collapsibleParentIps,
    clusters,
    maxHopDepth: tree.maxDepth,
    bounds: finalizeBounds(posMap, clusters, hiddenNodeIps),
  };
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildStandaloneTopologySvg(params: {
  graph: TopologyGraphPayload;
  visibleNodes: TopologyNode[];
  layout: TopologyComputedLayout;
  theme: TopologyTheme;
  heatmapEnabled: boolean;
  isKo: boolean;
  selectedIp: string | null;
  allowedEdgeIds?: Set<string>;
}): string {
  const {
    graph,
    visibleNodes,
    layout,
    theme,
    heatmapEnabled,
    isKo,
    selectedIp,
    allowedEdgeIds,
  } = params;
  const isLight = theme === 'white' || theme === 'beige';

  const bgHex =
    theme === 'beige'
      ? '#fcf8f2'
      : theme === 'white'
      ? '#ffffff'
      : theme === 'gray'
      ? '#18181b'
      : '#090f1d';
  const surfaceHex =
    theme === 'beige'
      ? '#f3ead9'
      : theme === 'white'
      ? '#f8fafc'
      : theme === 'gray'
      ? '#27272a'
      : '#0f172a';
  const borderHex =
    theme === 'beige'
      ? '#d8c39d'
      : theme === 'white'
      ? '#cbd5e1'
      : theme === 'gray'
      ? '#3f3f46'
      : '#1e293b';
  const textHex =
    theme === 'beige' ? '#2c1b0b' : isLight ? '#0f172a' : '#ffffff';
  const mutedHex =
    theme === 'beige' ? '#5c4328' : isLight ? '#334155' : '#cbd5e1';

  const pad = 48;
  const headerH = 56;
  const footerH = 38;

  const visibleIpSet = new Set(visibleNodes.map((n) => n.ip));
  const filteredEdges = allowedEdgeIds
    ? graph.edges.filter(
        (edge) =>
          visibleIpSet.has(edge.fromIp) &&
          visibleIpSet.has(edge.toIp) &&
          allowedEdgeIds.has(edge.id)
      )
    : graph.edges.filter(
        (edge) => visibleIpSet.has(edge.fromIp) && visibleIpSet.has(edge.toIp)
      );
  const exportNodes = allowedEdgeIds
    ? (() => {
        const edgeIps = new Set<string>();
        filteredEdges.forEach((e) => {
          edgeIps.add(e.fromIp);
          edgeIps.add(e.toIp);
        });
        return visibleNodes.filter((n) => edgeIps.has(n.ip));
      })()
    : visibleNodes;
  const exportNodeIpSet = new Set(exportNodes.map((n) => n.ip));
  const exportClusters =
    layout.mode === 'cluster'
      ? allowedEdgeIds
        ? layout.clusters.filter((c) => {
            for (const ip of exportNodeIpSet) {
              if (layout.nodeToClusterId.get(ip) === c.id) return true;
            }
            return false;
          })
        : layout.clusters
      : [];
  const exportClusterIdSet = new Set(exportClusters.map((c) => c.id));

  let effectiveBounds = layout.bounds;
  if (allowedEdgeIds && (exportNodes.length > 0 || exportClusters.length > 0)) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const includeRect = (x1: number, y1: number, x2: number, y2: number) => {
      if (x1 < minX) minX = x1;
      if (y1 < minY) minY = y1;
      if (x2 > maxX) maxX = x2;
      if (y2 > maxY) maxY = y2;
    };
    exportNodes.forEach((n) => {
      if (layout.hiddenNodeIps.has(n.ip)) return;
      const pt = layout.posMap.get(n.ip);
      if (!pt) return;
      includeRect(pt.x - 72, pt.y - 44, pt.x + 72, pt.y + 52);
    });
    exportClusters.forEach((c) => {
      includeRect(c.x, c.y, c.x + c.width, c.y + c.height);
    });
    if (Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY)) {
      effectiveBounds = {
        minX,
        minY,
        maxX,
        maxY,
        width: Math.max(320, maxX - minX),
        height: Math.max(200, maxY - minY),
      };
    }
  }

  const worldW = Math.ceil(effectiveBounds.width + pad * 2);
  const worldH = Math.ceil(effectiveBounds.height + pad * 2 + headerH + footerH);
  const offsetX = -effectiveBounds.minX + pad;
  const offsetY = -effectiveBounds.minY + pad + headerH;

  const hasMultiBlock =
    new Set(
      graph.nodes
        .filter((n) => !n.isUnmanagedHub && !n.isTraceTimeout && !n.ip.startsWith('lldp:'))
        .map((n) => n.ip.split('.').slice(0, 3).join('.'))
    ).size > 1;
  const nodeByIp = new Map(graph.nodes.map((n) => [n.ip, n]));
  const clusterById = new Map(layout.clusters.map((c) => [c.id, c]));

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${worldW}" height="${worldH}" viewBox="0 0 ${worldW} ${worldH}" text-rendering="geometricPrecision" shape-rendering="geometricPrecision" font-family="Inter, 'Pretendard', 'Malgun Gothic', 'Segoe UI', system-ui, sans-serif">`
  );
  parts.push(`<rect width="${worldW}" height="${worldH}" fill="${bgHex}" />`);

  const timestampStr = new Date().toLocaleString(isKo ? 'ko-KR' : 'en-US');
  const layoutLabel =
    layout.mode === 'cluster'
      ? isKo
        ? '스위치·VLAN 그룹형'
        : 'Cluster Layout'
      : layout.mode === 'radial'
      ? isKo
        ? '방사형 레이아웃'
        : 'Radial Layout'
      : isKo
      ? '다단계 계층형'
      : 'Multi-Tier Tree';
  parts.push(
    `<rect x="0" y="0" width="${worldW}" height="${headerH}" fill="${surfaceHex}" />`,
    `<line x1="0" y1="${headerH}" x2="${worldW}" y2="${headerH}" stroke="${borderHex}" stroke-width="1" />`,
    `<text x="20" y="24" font-size="14" font-weight="700" fill="${textHex}">Grid IP Scanner2 — ${escapeXml(
      graph.subnet
    )}.0 (${escapeXml(layoutLabel)})</text>`,
    `<text x="20" y="42" font-size="11" font-family="monospace" fill="${mutedHex}">Gateway: ${escapeXml(
      graph.gatewayIp
    )} · Nodes: ${exportNodes.length} · ${layout.maxHopDepth + 1} Tiers · ${escapeXml(timestampStr)}${
      heatmapEnabled ? ' · RTT Heatmap ON' : ''
    }${allowedEdgeIds ? ' · Edge Filter' : ''}</text>`
  );

  parts.push(`<g transform="translate(${offsetX}, ${offsetY})">`);

  if (layout.mode === 'radial' && layout.radialCenter && layout.radialRingRadii) {
    layout.radialRingRadii.forEach((r) => {
      parts.push(
        `<circle cx="${layout.radialCenter!.x}" cy="${layout.radialCenter!.y}" r="${r}" fill="none" stroke="${borderHex}" stroke-width="1" stroke-dasharray="4 6" opacity="0.7" />`
      );
    });
  }

  if (layout.mode === 'cluster') {
    exportClusters.forEach((c) => {
      if (allowedEdgeIds && !exportClusterIdSet.has(c.id)) return;
      const stroke = c.threatCount > 0 ? '#f43f5e' : c.kind === 'switch' ? '#06b6d4' : borderHex;
      parts.push(
        `<rect x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}" rx="12" fill="${surfaceHex}" stroke="${stroke}" stroke-width="1.2" opacity="0.92" />`,
        `<text x="${c.x + 14}" y="${c.y + 21}" font-size="12" font-weight="700" fill="${textHex}">${escapeXml(
          c.title
        )}</text>`,
        `<text x="${c.x + 14}" y="${c.y + 36}" font-size="10" font-family="monospace" fill="${mutedHex}">${escapeXml(
          c.subtitle
        )} · ${c.nodeCount}${isKo ? '대' : ' nodes'}${
          c.avgLatencyMs ? ` · ~${c.avgLatencyMs}ms` : ''
        }</text>`
      );
    });
  }

  const seenClusterEdge = new Set<string>();
  filteredEdges.forEach((edge) => {
    const fromHidden = layout.hiddenNodeIps.has(edge.fromIp);
    const toHidden = layout.hiddenNodeIps.has(edge.toIp);
    if (layout.mode !== 'cluster' && (fromHidden || toHidden)) return;

    const fromClusterId = layout.nodeToClusterId.get(edge.fromIp);
    const toClusterId = layout.nodeToClusterId.get(edge.toIp);
    if (fromHidden && toHidden && fromClusterId && fromClusterId === toClusterId) return;

    const p1 =
      fromHidden && fromClusterId
        ? (() => {
            const cl = clusterById.get(fromClusterId);
            return cl ? { x: cl.anchorX, y: cl.anchorY } : layout.posMap.get(edge.fromIp);
          })()
        : layout.posMap.get(edge.fromIp);
    const p2 =
      toHidden && toClusterId
        ? (() => {
            const cl = clusterById.get(toClusterId);
            return cl ? { x: cl.anchorX, y: cl.anchorY } : layout.posMap.get(edge.toIp);
          })()
        : layout.posMap.get(edge.toIp);

    if (!p1 || !p2) return;
    if (fromHidden || toHidden) {
      const ck = `${fromHidden ? fromClusterId : edge.fromIp}->${toHidden ? toClusterId : edge.toIp}`;
      if (seenClusterEdge.has(ck)) return;
      seenClusterEdge.add(ck);
    }

    const toNode = nodeByIp.get(edge.toIp);
    const style = getEdgeStrokeStyle(edge.relation, isLight, toNode?.latencyMs, heatmapEnabled, edge.linkOrigin);

    let d: string;
    if (layout.mode === 'radial') {
      d = `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`;
    } else {
      const midY = (p1.y + p2.y) / 2;
      d = `M ${p1.x} ${p1.y} C ${p1.x} ${midY}, ${p2.x} ${midY}, ${p2.x} ${p2.y}`;
    }

    parts.push(
      `<path d="${d}" fill="none" stroke="${style.stroke}" stroke-width="${style.strokeWidth}"${
        style.dash ? ` stroke-dasharray="${style.dash}"` : ''
      } opacity="${style.baseOpacity}" />`
    );

    const showEdgeLabel =
      edge.relation === 'switch_to_switch' ||
      edge.relation === 'trace_hop' ||
      edge.linkOrigin === 'unmanaged_hub' ||
      edge.linkOrigin === 'l2_lldp_passive';
    const edgeRttText =
      heatmapEnabled && typeof toNode?.latencyMs === 'number' && toNode.latencyMs >= 0
        ? `${toNode.latencyMs}ms${edge.label ? ` · ${edge.label}` : ''}`
        : edge.label || '';
    if (showEdgeLabel && edgeRttText) {
      const midLabelX = (p1.x + p2.x) / 2;
      const midLabelY = (p1.y + p2.y) / 2 - 4;
      const edgeHaloHex = layout.mode === 'cluster' ? surfaceHex : bgHex;
      parts.push(
        `<text x="${midLabelX}" y="${midLabelY}" text-anchor="middle" font-size="10.5" font-family="'JetBrains Mono', Consolas, 'Malgun Gothic', monospace" font-weight="700" fill="${textHex}" paint-order="stroke" stroke="${edgeHaloHex}" stroke-width="3.5" stroke-linejoin="round">${escapeXml(
          edgeRttText
        )}</text>`
      );
    }
  });

  exportNodes.forEach((n) => {
    if (layout.hiddenNodeIps.has(n.ip)) return;
    const pt = layout.posMap.get(n.ip);
    if (!pt) return;

    let stroke = isLight ? '#64748b' : '#38bdf8';
    if (n.tier === 'gateway') stroke = '#10b981';
    if (n.isSwitch && n.tier !== 'gateway') stroke = '#06b6d4';
    if (n.isUnmanagedHub) stroke = '#f59e0b';
    if (n.tier === 'vm') stroke = '#818cf8';
    if (n.isTraceHop) stroke = '#0ea5e9';
    if (n.riskState === 'conflict') stroke = '#f43f5e';
    if (n.riskState === 'proxy_arp') stroke = '#0ea5e9';
    if (n.riskState === 'soft_trust' || n.isTraceTimeout) stroke = '#f59e0b';
    if (n.riskState === 'intruder') stroke = '#a855f7';

    const rttVal = n.liveRttMs ?? n.latencyMs;
    if (heatmapEnabled && typeof rttVal === 'number' && rttVal >= 0 && n.riskState === 'normal' && !n.isTraceTimeout) {
      stroke = getLatencyHeatStyle(rttVal, isLight).color;
    }

    const isSel = selectedIp === n.ip;
    const r = n.tier === 'gateway' ? 19 : n.isSwitch || n.isUnmanagedHub ? 16 : 12;
    const shortIp = n.isTraceTimeout
      ? `* (H${n.traceHopNumber ?? '?'})`
      : n.isUnmanagedHub
      ? (n.hubPortName || 'HUB')
      : n.ip.startsWith('lldp:')
      ? 'LLDP'
      : n.ip.split('.').slice(-2).join('.');
    const shortLabel = (n.label || n.ip).slice(0, 16);

    parts.push(`<g transform="translate(${pt.x}, ${pt.y})">`);
    if (isSel) {
      parts.push(`<circle r="${r + 5}" fill="none" stroke="#0ea5e9" stroke-width="2" opacity="0.7" />`);
    }
    if (n.tier === 'gateway') {
      parts.push(
        `<polygon points="0,-19 17,-9 17,9 0,19 -17,9 -17,-9" fill="${bgHex}" stroke="${stroke}" stroke-width="2.6" />`
      );
    } else if (n.isUnmanagedHub) {
      parts.push(
        `<polygon points="-15,-9 15,-9 11,12 -11,12" fill="${bgHex}" stroke="${stroke}" stroke-width="2.2" stroke-dasharray="3 2" />`
      );
    } else if (n.isSwitch) {
      parts.push(
        `<rect x="-14" y="-14" width="28" height="28" rx="6" fill="${bgHex}" stroke="${stroke}" stroke-width="2.4" />`
      );
    } else {
      parts.push(
        `<circle r="${r}" fill="${bgHex}" stroke="${stroke}" stroke-width="2.2"${n.isTraceTimeout ? ' stroke-dasharray="3 2"' : ''} />`
      );
    }

    const captionTop = n.isTraceTimeout
      ? `* H${n.traceHopNumber ?? '?'}`
      : n.isUnmanagedHub
      ? escapeXml(n.hubPortName || 'HUB')
      : n.ip.startsWith('lldp:')
      ? 'LLDP SW'
      : hasMultiBlock
      ? escapeXml(n.ip.split('.').slice(-2).join('.'))
      : `.${escapeXml(n.ip.split('.')[3] || shortIp)}`;
    const haloHex = layout.mode === 'cluster' ? surfaceHex : bgHex;
    parts.push(
      `<text y="${r + 14}" text-anchor="middle" font-size="11.5" font-family="'JetBrains Mono', Consolas, 'Malgun Gothic', monospace" font-weight="700" fill="${textHex}" paint-order="stroke" stroke="${haloHex}" stroke-width="3.5" stroke-linejoin="round">${captionTop}</text>`,
      `<text y="${r + 27}" text-anchor="middle" font-size="10" font-weight="600" fill="${mutedHex}" paint-order="stroke" stroke="${haloHex}" stroke-width="3" stroke-linejoin="round">${escapeXml(
        shortLabel
      )}${typeof rttVal === 'number' && rttVal >= 0 ? ` · ${rttVal}ms` : ''}</text>`
    );
    parts.push('</g>');
  });

  parts.push('</g>');

  const footerY = worldH - footerH;
  const legendText = heatmapEnabled
    ? isKo
      ? 'RTT 히트맵: <15ms 쾌적(녹) · 15-59ms 보통(청) · 60-149ms 주의(황) · 150ms+ 병목(적)'
      : 'RTT Heatmap: <15ms Fast (Green) · 15-59ms Normal (Blue) · 60-149ms Elevated (Amber) · 150ms+ Slow (Red)'
    : isKo
    ? '육각형: 게이트웨이 · 사각: 스위치 · 황색점선: 더미허브 · 청록: LLDP/L2 · 보라점선: VM호스트 · 적색: 충돌'
    : 'Hex: Gateway · Square: Switch · Amber: Dummy Hub · Cyan: LLDP/L2 · Indigo Dash: VM Host · Red: Conflict';
  parts.push(
    `<rect x="0" y="${footerY}" width="${worldW}" height="${footerH}" fill="${surfaceHex}" />`,
    `<line x1="0" y1="${footerY}" x2="${worldW}" y2="${footerY}" stroke="${borderHex}" stroke-width="1" />`,
    `<text x="20" y="${footerY + 23}" font-size="10.5" font-family="monospace" fill="${mutedHex}">${escapeXml(
      legendText
    )}</text>`
  );

  parts.push('</svg>');
  return parts.join('\n');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportTopologyAsSvg(
  svgMarkup: string,
  subnet: string,
  mode: TopologyLayoutMode
): void {
  const cleanSubnet = subnet.replace(/[^a-zA-Z0-9._-]/g, '_');
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  triggerBlobDownload(blob, `grid-topology-${cleanSubnet}-${mode}.svg`);
}

export async function exportTopologyAsPng(
  svgMarkup: string,
  subnet: string,
  mode: TopologyLayoutMode
): Promise<boolean> {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = svgUrl;
    });

    const natW = Math.max(320, img.naturalWidth || 1200);
    const natH = Math.max(240, img.naturalHeight || 720);
    const scale = Math.min(2, 4096 / Math.max(natW, natH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(natW * scale);
    canvas.height = Math.round(natH * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, natW, natH);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) return false;

    const cleanSubnet = subnet.replace(/[^a-zA-Z0-9._-]/g, '_');
    triggerBlobDownload(pngBlob, `grid-topology-${cleanSubnet}-${mode}.png`);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export async function exportMinimapAsPng(params: {
  svgElement: SVGSVGElement;
  width: number;
  height: number;
  theme: TopologyTheme;
  subnet: string;
  mode: TopologyLayoutMode;
  zoomPct: number;
  isKo: boolean;
}): Promise<boolean> {
  const { svgElement, width, height, theme, subnet, mode, zoomPct, isKo } = params;
  const isLight = theme === 'white' || theme === 'beige';

  const frameBgHex =
    theme === 'beige'
      ? '#f8f1e4'
      : theme === 'white'
      ? '#ffffff'
      : theme === 'gray'
      ? '#18181b'
      : '#0f172a';
  const mapBgHex = isLight ? '#f1f5f9' : '#020617';
  const borderHex =
    theme === 'beige'
      ? '#d8c198'
      : theme === 'white'
      ? '#cbd5e1'
      : theme === 'gray'
      ? '#3f3f46'
      : '#1e293b';
  const textHex = theme === 'beige' ? '#3d2711' : isLight ? '#0f172a' : '#f1f5f9';
  const mutedHex = theme === 'beige' ? '#7c6244' : isLight ? '#64748b' : '#94a3b8';

  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const serializedSvg = new XMLSerializer().serializeToString(clone);
  const svgBlob = new Blob([serializedSvg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = svgUrl;
    });

    const scale = 3;
    const pad = 10;
    const headerH = 26;
    const totalW = Math.max(180, Math.round(width + pad * 2));
    const totalH = Math.max(120, Math.round(height + headerH + pad * 2));

    const canvas = document.createElement('canvas');
    canvas.width = totalW * scale;
    canvas.height = totalH * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.scale(scale, scale);

    ctx.fillStyle = frameBgHex;
    ctx.fillRect(0, 0, totalW, totalH);

    const modeLabel =
      mode === 'cluster'
        ? isKo
          ? '그룹형'
          : 'Cluster'
        : mode === 'radial'
        ? isKo
          ? '방사형'
          : 'Radial'
        : isKo
        ? '계층형'
        : 'Hierarchy';
    ctx.fillStyle = textHex;
    ctx.font = '700 10.5px monospace';
    ctx.fillText(`Minimap · ${subnet}.0`, pad, 17);

    ctx.fillStyle = mutedHex;
    ctx.font = '600 9.5px monospace';
    const rightText = `${modeLabel} · ${zoomPct}%`;
    const rightWidth = ctx.measureText(rightText).width;
    ctx.fillText(rightText, totalW - pad - rightWidth, 17);

    const mapX = pad;
    const mapY = headerH + 2;
    ctx.fillStyle = mapBgHex;
    ctx.fillRect(mapX, mapY, width, height);
    ctx.drawImage(img, mapX, mapY, width, height);

    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 1;
    ctx.strokeRect(mapX + 0.5, mapY + 0.5, width - 1, height - 1);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) return false;

    const cleanSubnet = subnet.replace(/[^a-zA-Z0-9._-]/g, '_');
    triggerBlobDownload(pngBlob, `grid-minimap-${cleanSubnet}-${mode}.png`);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export type TopologyFilterMode =
  | 'all'
  | 'fault_warning'
  | 'threats'
  | 'proxy_arp'
  | 'soft_trust'
  | 'l2_mapped'
  | 'unmanaged_hub'
  | 'virtual';

export function computeTopologyFilterSubset(
  nodes: TopologyNode[],
  gatewayIp: string | undefined,
  filterMode: TopologyFilterMode,
  faultIpSet?: Set<string>
): { filteredNodes: TopologyNode[]; filterMatchedIpSet: Set<string> } {
  if (filterMode === 'all') {
    return {
      filteredNodes: nodes,
      filterMatchedIpSet: new Set(nodes.map((n) => n.ip)),
    };
  }

  const byIp = new Map(nodes.map((n) => [n.ip, n]));
  const childrenByParent = new Map<string, string[]>();
  nodes.forEach((n) => {
    if (!n.parentIp) return;
    const list = childrenByParent.get(n.parentIp) || [];
    list.push(n.ip);
    childrenByParent.set(n.parentIp, list);
  });

  const matched = new Set<string>();
  nodes.forEach((n) => {
    if (filterMode === 'fault_warning' && faultIpSet?.has(n.ip)) {
      matched.add(n.ip);
    } else if (filterMode === 'threats' && (n.riskState === 'conflict' || n.riskState === 'intruder')) {
      matched.add(n.ip);
    } else if (filterMode === 'proxy_arp' && n.riskState === 'proxy_arp') {
      matched.add(n.ip);
    } else if (filterMode === 'soft_trust' && n.riskState === 'soft_trust') {
      matched.add(n.ip);
    } else if (filterMode === 'l2_mapped' && Boolean(n.isSwitch || n.switchPort || n.isUnmanagedHub)) {
      matched.add(n.ip);
    } else if (filterMode === 'unmanaged_hub' && Boolean(n.isUnmanagedHub || n.isCustomUnmanagedHub)) {
      matched.add(n.ip);
    } else if (filterMode === 'virtual' && Boolean(n.tier === 'vm' || n.isVirtualHost)) {
      matched.add(n.ip);
    }
  });

  const keep = new Set<string>();
  if (gatewayIp && byIp.has(gatewayIp)) {
    keep.add(gatewayIp);
  }
  matched.forEach((ip) => {
    keep.add(ip);
    // Include upstream chain back to gateway
    let cur = byIp.get(ip)?.parentIp;
    const seenUp = new Set<string>([ip]);
    while (cur && !seenUp.has(cur) && byIp.has(cur)) {
      seenUp.add(cur);
      keep.add(cur);
      cur = byIp.get(cur)?.parentIp;
    }
    // For unmanaged hubs, also preserve attached downstream hosts for full intermediate-path visibility
    if (filterMode === 'unmanaged_hub') {
      const queue = [...(childrenByParent.get(ip) || [])];
      const seenDown = new Set<string>([ip]);
      while (queue.length > 0) {
        const childIp = queue.shift()!;
        if (seenDown.has(childIp) || !byIp.has(childIp)) continue;
        seenDown.add(childIp);
        keep.add(childIp);
        const grandChildren = childrenByParent.get(childIp);
        if (grandChildren && grandChildren.length > 0) {
          queue.push(...grandChildren);
        }
      }
    }
  });

  return {
    filteredNodes: nodes.filter((n) => keep.has(n.ip)),
    filterMatchedIpSet: matched,
  };
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Mitigate spreadsheet formula injection when opened in Excel/LibreOffice
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildTopologyExportJson(params: {
  graph: TopologyGraphPayload;
  visibleNodes: TopologyNode[];
  layoutMode: TopologyLayoutMode;
  filterMode: TopologyFilterMode;
  exportedAt?: string;
  allowedEdgeIds?: Set<string>;
  edgeHealthFilter?: string;
}): string {
  const {
    graph,
    visibleNodes,
    layoutMode,
    filterMode,
    exportedAt,
    allowedEdgeIds,
    edgeHealthFilter,
  } = params;
  const visibleSet = new Set(visibleNodes.map((n) => n.ip));
  const visibleEdges = graph.edges.filter(
    (e) =>
      visibleSet.has(e.fromIp) &&
      visibleSet.has(e.toIp) &&
      (!allowedEdgeIds || allowedEdgeIds.has(e.id))
  );
  const effectiveNodes = allowedEdgeIds
    ? (() => {
        const edgeIps = new Set<string>();
        visibleEdges.forEach((e) => {
          edgeIps.add(e.fromIp);
          edgeIps.add(e.toIp);
        });
        return visibleNodes.filter((n) => edgeIps.has(n.ip));
      })()
    : visibleNodes;
  const unmanagedHubCount = effectiveNodes.filter((n) => Boolean(n.isUnmanagedHub || n.isCustomUnmanagedHub)).length;
  const payload = {
    schemaVersion: 1,
    exportedAt: exportedAt || new Date().toISOString(),
    subnet: graph.subnet,
    gatewayIp: graph.gatewayIp || null,
    layoutMode,
    filterMode,
    ...(edgeHealthFilter && edgeHealthFilter !== 'all' ? { edgeHealthFilter } : {}),
    summary: {
      totalNodes: effectiveNodes.length,
      totalEdges: visibleEdges.length,
      switchCount: effectiveNodes.filter((n) => Boolean(n.isSwitch)).length,
      unmanagedHubCount,
      conflictCount: effectiveNodes.filter((n) => n.riskState === 'conflict').length,
      intruderCount: effectiveNodes.filter((n) => n.riskState === 'intruder').length,
      proxyArpCount: effectiveNodes.filter((n) => n.riskState === 'proxy_arp').length,
    },
    nodes: effectiveNodes.map((n) => ({
      ip: n.ip,
      label: n.label,
      tier: n.tier,
      riskState: n.riskState,
      mac: n.mac || '',
      vendor: n.switchVendor || n.vendor || '',
      deviceType: n.deviceType || '',
      parentIp: n.parentIp || '',
      hopDepth: n.hopDepth ?? 0,
      isSwitch: Boolean(n.isSwitch),
      isUnmanagedHub: Boolean(n.isUnmanagedHub),
      isCustomUnmanagedHub: Boolean(n.isCustomUnmanagedHub),
      hubPlacementId: n.hubPlacementId || '',
      hubSourceMethod: n.hubSourceMethod || '',
      switchName: n.switchName || '',
      switchPort: n.switchPort || n.hubPortName || '',
      vlanId: n.vlanId ?? null,
      speedMbps: n.speedMbps ?? null,
      latencyMs: n.liveRttMs ?? n.latencyMs ?? null,
      openPorts: n.openPorts || [],
      linkOrigin: n.linkOrigin || '',
      reason: n.reason || '',
    })),
    edges: visibleEdges.map((e) => ({
      id: e.id,
      fromIp: e.fromIp,
      toIp: e.toIp,
      relation: e.relation,
      linkOrigin: e.linkOrigin || '',
      label: e.label || '',
      switchPort: e.switchPort || e.localPort || '',
      remotePort: e.remotePort || '',
      vlanId: e.vlanId ?? null,
      speedMbps: e.speedMbps ?? null,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function buildTopologyExportCsv(params: {
  graph: TopologyGraphPayload;
  visibleNodes: TopologyNode[];
  allowedEdgeIds?: Set<string>;
}): string {
  const { graph, visibleNodes, allowedEdgeIds } = params;
  const exportNodes = allowedEdgeIds
    ? (() => {
        const edgeIps = new Set<string>();
        graph.edges.forEach((e) => {
          if (allowedEdgeIds.has(e.id)) {
            edgeIps.add(e.fromIp);
            edgeIps.add(e.toIp);
          }
        });
        return visibleNodes.filter((n) => edgeIps.has(n.ip));
      })()
    : visibleNodes;
  const headers = [
    'ip',
    'label',
    'tier',
    'riskState',
    'mac',
    'vendor',
    'deviceType',
    'parentIp',
    'hopDepth',
    'isSwitch',
    'isUnmanagedHub',
    'hubPlacementId',
    'hubSourceMethod',
    'switchName',
    'switchPort',
    'vlanId',
    'speedMbps',
    'latencyMs',
    'openPorts',
    'linkOrigin',
    'reason',
  ];
  const lines = [headers.join(',')];
  exportNodes.forEach((n) => {
    const row = [
      n.ip,
      n.label,
      n.tier,
      n.riskState,
      n.mac || '',
      n.switchVendor || n.vendor || '',
      n.deviceType || '',
      n.parentIp || '',
      n.hopDepth ?? 0,
      n.isSwitch ? 'true' : 'false',
      n.isUnmanagedHub || n.isCustomUnmanagedHub ? 'true' : 'false',
      n.hubPlacementId || '',
      n.hubSourceMethod || '',
      n.switchName || '',
      n.switchPort || n.hubPortName || '',
      n.vlanId ?? '',
      n.speedMbps ?? '',
      n.liveRttMs ?? n.latencyMs ?? '',
      (n.openPorts || []).join(';'),
      n.linkOrigin || '',
      n.reason || '',
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  });
  return '\uFEFF' + lines.join('\r\n');
}

export function exportTopologyAsJson(
  jsonText: string,
  subnet: string,
  mode: TopologyLayoutMode
): void {
  const cleanSubnet = subnet.replace(/[^a-zA-Z0-9._-]/g, '_');
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, `grid-topology-${cleanSubnet}-${mode}.json`);
}

export function exportTopologyAsCsv(
  csvText: string,
  subnet: string,
  mode: TopologyLayoutMode
): void {
  const cleanSubnet = subnet.replace(/[^a-zA-Z0-9._-]/g, '_');
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, `grid-topology-${cleanSubnet}-${mode}.csv`);
}

