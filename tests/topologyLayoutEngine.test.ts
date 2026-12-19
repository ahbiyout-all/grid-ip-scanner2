import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStandaloneTopologySvg,
  buildTopologyExportCsv,
  buildTopologyExportJson,
  computeTopologyFilterSubset,
  computeTopologyLayout,
  escapeCsvCell,
} from '../services/topologyLayoutEngine';
import { TopologyGraphPayload } from '../types';

test('buildStandaloneTopologySvg renders geometricPrecision attributes, multi-block captions, and escaped edge labels', () => {
  const graph: TopologyGraphPayload = {
    subnet: '10.20.0',
    gatewayIp: '10.20.0.1',
    nodes: [
      {
        ip: '10.20.0.1',
        label: 'Core Gateway',
        tier: 'gateway',
        riskState: 'normal',
        isActive: true,
        openPortCount: 1,
        hopDepth: 0,
      },
      {
        ip: '10.20.0.2',
        label: 'Access Switch <Core>',
        tier: 'infra',
        riskState: 'normal',
        isActive: true,
        isSwitch: true,
        openPortCount: 2,
        hopDepth: 1,
        parentIp: '10.20.0.1',
      },
      {
        ip: '10.20.1.50',
        label: 'Workstation-50',
        tier: 'endpoint',
        riskState: 'normal',
        isActive: true,
        openPortCount: 0,
        latencyMs: 6,
        hopDepth: 2,
        parentIp: '10.20.0.2',
      },
    ],
    edges: [
      {
        id: 'e-gw-sw',
        fromIp: '10.20.0.1',
        toIp: '10.20.0.2',
        relation: 'switch_to_switch',
        linkOrigin: 'lldp_uplink',
        label: 'Gi1/0/48',
      },
      {
        id: 'e-sw-host',
        fromIp: '10.20.0.2',
        toIp: '10.20.1.50',
        relation: 'physical_port',
        linkOrigin: 'l2_lldp_passive',
        label: 'Port 12 & PoE',
      },
    ],
  };

  const layout = computeTopologyLayout({
    nodes: graph.nodes,
    edges: graph.edges,
    gatewayIp: graph.gatewayIp,
    mode: 'hierarchical',
    customPositions: {},
    collapsedClusters: new Set(),
    isKo: true,
  });

  const svg = buildStandaloneTopologySvg({
    graph,
    layout,
    visibleNodes: graph.nodes,
    theme: 'dark',
    heatmapEnabled: false,
    selectedIp: '10.20.1.50',
    isKo: true,
  });

  assert.ok(svg.includes('text-rendering="geometricPrecision"'));
  assert.ok(svg.includes('shape-rendering="geometricPrecision"'));
  assert.ok(svg.includes('paint-order="stroke"'));
  // Multi-block CIDR retains last two octets (1.50) rather than truncating to .50
  assert.ok(svg.includes('>1.50</text>'));
  // Switch / passive L2 edge labels are rendered & XML-escaped
  assert.ok(svg.includes('>Gi1/0/48</text>'));
  assert.ok(svg.includes('>Port 12 &amp; PoE</text>'));
});

test('Scenario TS-6: computeTopologyLayout and SVG renderer position virtual and promoted unmanaged hubs cleanly in hierarchical & radial views', () => {
  const graph: TopologyGraphPayload = {
    subnet: '192.168.70',
    gatewayIp: '192.168.70.1',
    nodes: [
      {
        ip: '192.168.70.1',
        label: 'Main Gateway',
        tier: 'gateway',
        riskState: 'normal',
        isActive: true,
        openPortCount: 1,
        hopDepth: 0,
      },
      {
        ip: 'unmanaged-hub::custom::desk-1',
        id: 'unmanaged-hub::custom::desk-1',
        label: 'Desk 5-Port Hub',
        tier: 'infra',
        riskState: 'normal',
        isActive: true,
        isUnmanagedHub: true,
        isCustomUnmanagedHub: true,
        hubPortName: 'ETH-3',
        openPortCount: 0,
        hopDepth: 1,
        parentIp: '192.168.70.1',
      },
      {
        ip: '192.168.70.20',
        label: 'TP-Link TL-SG108E',
        tier: 'infra',
        riskState: 'normal',
        isActive: true,
        isUnmanagedHub: true,
        isCustomUnmanagedHub: true,
        openPortCount: 1,
        hopDepth: 1,
        parentIp: '192.168.70.1',
      },
      {
        ip: '192.168.70.51',
        label: 'PC-1',
        tier: 'endpoint',
        riskState: 'normal',
        isActive: true,
        openPortCount: 0,
        latencyMs: 5,
        hopDepth: 2,
        parentIp: 'unmanaged-hub::custom::desk-1',
      },
      {
        ip: '192.168.70.52',
        label: 'Printer-1',
        tier: 'endpoint',
        riskState: 'normal',
        isActive: true,
        openPortCount: 1,
        latencyMs: 4,
        hopDepth: 2,
        parentIp: '192.168.70.20',
      },
    ],
    edges: [
      {
        id: 'gw->vhub',
        fromIp: '192.168.70.1',
        toIp: 'unmanaged-hub::custom::desk-1',
        relation: 'physical_port',
        linkOrigin: 'unmanaged_hub',
        label: 'ETH-3 · Dummy Hub',
      },
      {
        id: 'vhub->pc1',
        fromIp: 'unmanaged-hub::custom::desk-1',
        toIp: '192.168.70.51',
        relation: 'physical_port',
        linkOrigin: 'unmanaged_hub',
        label: 'Desk 5-Port Hub',
      },
      {
        id: 'gw->phub',
        fromIp: '192.168.70.1',
        toIp: '192.168.70.20',
        relation: 'physical_port',
        linkOrigin: 'unmanaged_hub',
        label: 'Dummy Hub',
      },
      {
        id: 'phub->prn',
        fromIp: '192.168.70.20',
        toIp: '192.168.70.52',
        relation: 'physical_port',
        linkOrigin: 'unmanaged_hub',
        label: 'TP-Link TL-SG108E',
      },
    ],
  };

  for (const mode of ['hierarchical', 'radial'] as const) {
    const layout = computeTopologyLayout({
      nodes: graph.nodes,
      edges: graph.edges,
      gatewayIp: graph.gatewayIp,
      mode,
      customPositions: {},
      collapsedClusters: new Set(),
      isKo: true,
    });

    assert.equal(layout.posMap.size, graph.nodes.length, `${mode} layout must place every hub & child node`);
    for (const [ip, pt] of layout.posMap.entries()) {
      assert.ok(Number.isFinite(pt.x) && Number.isFinite(pt.y), `${mode} non-finite coordinates for ${ip}`);
    }
    if (mode === 'hierarchical') {
      const gwY = layout.posMap.get('192.168.70.1')!.y;
      const vHubY = layout.posMap.get('unmanaged-hub::custom::desk-1')!.y;
      const pcY = layout.posMap.get('192.168.70.51')!.y;
      assert.ok(gwY < vHubY && vHubY < pcY, 'hierarchical tiers must order Gateway < Intermediate Hub < Child');
    }

    const svg = buildStandaloneTopologySvg({
      graph,
      layout,
      visibleNodes: graph.nodes,
      theme: 'dark',
      heatmapEnabled: false,
      selectedIp: 'unmanaged-hub::custom::desk-1',
      isKo: true,
    });
    assert.ok(svg.includes('Desk 5-Port Hub'));
    assert.ok(svg.includes('TP-Link TL-SG108E'));
    assert.ok(svg.includes('ETH-3 · Dummy Hub'));
  }
});

test('computeTopologyFilterSubset isolates unmanaged hubs along with upstream chain and downstream hosts', () => {
  const nodes: TopologyGraphPayload['nodes'] = [
    {
      ip: '192.168.10.1',
      label: 'Core GW',
      tier: 'gateway',
      riskState: 'normal',
      openPortCount: 1,
    },
    {
      ip: '192.168.10.2',
      label: 'Switch A',
      tier: 'infra',
      isSwitch: true,
      riskState: 'normal',
      openPortCount: 1,
      parentIp: '192.168.10.1',
    },
    {
      ip: 'unmanaged-hub::custom::lab',
      id: 'unmanaged-hub::custom::lab',
      label: '=Lab Hub',
      tier: 'infra',
      isUnmanagedHub: true,
      isCustomUnmanagedHub: true,
      hubPlacementId: 'hub-lab-1',
      hubSourceMethod: 'manual_intermediate',
      riskState: 'normal',
      openPortCount: 0,
      parentIp: '192.168.10.2',
    },
    {
      ip: '192.168.10.50',
      label: 'Behind Hub PC',
      tier: 'endpoint',
      riskState: 'conflict',
      reason: 'IP 충돌 의심',
      openPortCount: 1,
      openPorts: [445, 3389],
      parentIp: 'unmanaged-hub::custom::lab',
    },
    {
      ip: '192.168.10.99',
      label: 'Direct Host (excluded)',
      tier: 'endpoint',
      riskState: 'normal',
      openPortCount: 0,
      parentIp: '192.168.10.1',
    },
  ];

  const subset = computeTopologyFilterSubset(nodes, '192.168.10.1', 'unmanaged_hub');
  const keptIps = subset.filteredNodes.map((n) => n.ip);
  assert.deepEqual(Array.from(subset.filterMatchedIpSet), ['unmanaged-hub::custom::lab']);
  assert.ok(keptIps.includes('192.168.10.1'), 'gateway must stay visible');
  assert.ok(keptIps.includes('192.168.10.2'), 'upstream switch must stay visible');
  assert.ok(keptIps.includes('unmanaged-hub::custom::lab'), 'unmanaged hub must stay visible');
  assert.ok(keptIps.includes('192.168.10.50'), 'downstream host under hub must stay visible');
  assert.ok(!keptIps.includes('192.168.10.99'), 'unrelated host must be excluded');
});

test('escapeCsvCell and topology JSON/CSV exports serialize hub metadata and neutralize formula injection', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+1+1'), `'+1+1`);
  assert.equal(escapeCsvCell('normal, value'), '"normal, value"');
  assert.equal(escapeCsvCell('simple'), 'simple');

  const graph: TopologyGraphPayload = {
    subnet: '10.50.0',
    gatewayIp: '10.50.0.1',
    nodes: [
      {
        ip: '10.50.0.1',
        label: 'GW',
        tier: 'gateway',
        riskState: 'normal',
        openPortCount: 1,
      },
      {
        ip: 'unmanaged-hub::custom::h1',
        id: 'unmanaged-hub::custom::h1',
        label: '=Injected Hub',
        tier: 'infra',
        isUnmanagedHub: true,
        isCustomUnmanagedHub: true,
        hubPlacementId: 'hp-1',
        hubSourceMethod: 'manual_intermediate',
        switchPort: 'Gi1/0/8',
        riskState: 'normal',
        openPortCount: 0,
        parentIp: '10.50.0.1',
      },
      {
        ip: '10.50.0.25',
        label: 'WS-25',
        tier: 'endpoint',
        riskState: 'conflict',
        reason: 'Hardware takeover',
        mac: 'AA:BB:CC:DD:EE:FF',
        vendor: 'Dell Inc.',
        openPortCount: 2,
        openPorts: [445, 3389],
        latencyMs: 3,
        parentIp: 'unmanaged-hub::custom::h1',
      },
      {
        ip: '10.50.0.90',
        label: 'Hidden Host',
        tier: 'endpoint',
        riskState: 'normal',
        openPortCount: 0,
        parentIp: '10.50.0.1',
      },
    ],
    edges: [
      {
        id: 'e1',
        fromIp: '10.50.0.1',
        toIp: 'unmanaged-hub::custom::h1',
        relation: 'physical_port',
      },
      {
        id: 'e2',
        fromIp: 'unmanaged-hub::custom::h1',
        toIp: '10.50.0.25',
        relation: 'physical_port',
      },
      {
        id: 'e3',
        fromIp: '10.50.0.1',
        toIp: '10.50.0.90',
        relation: 'l3_hop',
      },
    ],
  };

  const visibleNodes = graph.nodes.slice(0, 3);
  const jsonText = buildTopologyExportJson({
    graph,
    visibleNodes,
    layoutMode: 'hierarchical',
    filterMode: 'unmanaged_hub',
    exportedAt: '2026-12-18T00:00:00.000Z',
  });
  const parsed = JSON.parse(jsonText);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.summary.totalNodes, 3);
  assert.equal(parsed.summary.totalEdges, 2);
  assert.equal(parsed.summary.unmanagedHubCount, 1);
  assert.equal(parsed.summary.conflictCount, 1);
  assert.equal(parsed.nodes[1].hubPlacementId, 'hp-1');

  const csvText = buildTopologyExportCsv({ graph, visibleNodes });
  assert.ok(csvText.startsWith('\uFEFFip,label,tier,'));
  assert.ok(csvText.includes("'=Injected Hub"), 'CSV label starting with = must be formula-neutralized');
  assert.ok(csvText.includes('445;3389'));
  assert.ok(csvText.includes('Hardware takeover'));
  assert.ok(!csvText.includes('Hidden Host'), 'CSV export should include only visibleNodes');
});

