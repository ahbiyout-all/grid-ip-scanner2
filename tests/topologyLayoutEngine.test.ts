import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStandaloneTopologySvg, computeTopologyLayout } from '../services/topologyLayoutEngine';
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
