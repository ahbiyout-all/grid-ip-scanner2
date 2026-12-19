import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTopologySearchMatches,
  computeFaultPathHighlightSet,
  computeGridTableKeyboardStep,
  computeTopologyKeyboardMove,
} from '../services/topologySearchAndFaultUtils';
import { computeTopologyFilterSubset } from '../services/topologyLayoutEngine';
import type {
  DeviceAlias,
  ScanResult,
  SnmpL2MappingResult,
  TopologyGraphPayload,
  TopologyNode,
} from '../types';

function makeNode(overrides: Partial<TopologyNode> & { ip: string }): TopologyNode {
  return {
    ip: overrides.ip,
    label: overrides.label || overrides.ip,
    tier: overrides.tier || 'endpoint',
    riskState: overrides.riskState || 'normal',
    isActive: overrides.isActive ?? true,
    openPortCount: overrides.openPortCount ?? 0,
    hopDepth: overrides.hopDepth ?? 1,
    ...overrides,
  };
}

test('buildTopologySearchMatches categorizes switch, port, alias, and hidden filter hits', () => {
  const nodes: TopologyNode[] = [
    makeNode({
      ip: '192.168.10.1',
      label: 'Core-GW',
      tier: 'gateway',
      hopDepth: 0,
    }),
    makeNode({
      ip: '192.168.10.2',
      label: 'Floor2-SW',
      tier: 'infra',
      isSwitch: true,
      switchName: 'Cisco-2960X',
      switchModel: 'WS-C2960X-24PS',
      hopDepth: 1,
      parentIp: '192.168.10.1',
    }),
    makeNode({
      ip: '192.168.10.45',
      mac: 'AA:BB:CC:DD:EE:45',
      label: 'nvr-cam-04',
      vendor: 'Hikvision',
      switchName: 'Cisco-2960X',
      switchIp: '192.168.10.2',
      switchPort: 'Gi1/0/5',
      vlanId: 20,
      openPorts: [554, 8000],
      hopDepth: 2,
      parentIp: '192.168.10.2',
    }),
    makeNode({
      ip: '192.168.10.99',
      mac: 'AA:BB:CC:DD:EE:99',
      label: 'backup-nas',
      vendor: 'Synology',
      switchPort: 'Gi1/0/12',
      hopDepth: 2,
      parentIp: '192.168.10.2',
    }),
  ];

  const aliases: Record<string, DeviceAlias> = {
    'AA:BB:CC:DD:EE:45': {
      mac: 'AA:BB:CC:DD:EE:45',
      nickname: '로비 CCTV NVR',
      notes: '1층 출입구 녹화기',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  };

  const visibleIpSet = new Set(['192.168.10.1', '192.168.10.2']);

  // Port search match
  const portHits = buildTopologySearchMatches({
    nodes,
    query: 'Gi1/0/5',
    aliases,
    visibleIpSet,
  });
  assert.equal(portHits.length, 1);
  assert.equal(portHits[0].ip, '192.168.10.45');
  assert.equal(portHits[0].category, 'port');
  assert.equal(portHits[0].isHiddenByFilter, true);

  // Switch search ranks switch node above attached clients
  const switchHits = buildTopologySearchMatches({
    nodes,
    query: 'Cisco-2960X',
    aliases,
    visibleIpSet,
  });
  assert.equal(switchHits.length, 2);
  assert.equal(switchHits[0].ip, '192.168.10.2');
  assert.equal(switchHits[0].category, 'switch');
  assert.equal(switchHits[0].isHiddenByFilter, false);

  // Korean alias nickname search
  const aliasHits = buildTopologySearchMatches({
    nodes,
    query: '로비 CCTV',
    aliases,
    visibleIpSet,
  });
  assert.equal(aliasHits.length, 1);
  assert.equal(aliasHits[0].ip, '192.168.10.45');
  assert.equal(aliasHits[0].aliasName, '로비 CCTV NVR');

  // Exact IP match ranks first
  const exactIpHits = buildTopologySearchMatches({
    nodes,
    query: '192.168.10.99',
    aliases,
  });
  assert.equal(exactIpHits[0].ip, '192.168.10.99');
  assert.equal(exactIpHits[0].category, 'device');
});

test('computeFaultPathHighlightSet traces critical & warning paths and respects critical precedence', () => {
  const graph: TopologyGraphPayload = {
    subnet: '10.0.10',
    gatewayIp: '10.0.10.1',
    nodes: [
      makeNode({ ip: '10.0.10.1', label: 'GW', tier: 'gateway', hopDepth: 0 }),
      makeNode({
        ip: '10.0.10.2',
        label: 'Dist-SW',
        tier: 'infra',
        isSwitch: true,
        hopDepth: 1,
        parentIp: '10.0.10.1',
      }),
      makeNode({
        ip: '10.0.10.20',
        label: 'HighRtt-PC',
        hopDepth: 2,
        parentIp: '10.0.10.2',
        latencyMs: 95,
      }),
      makeNode({
        ip: '10.0.10.30',
        label: 'Conflict-Host',
        riskState: 'conflict',
        reason: '중복 MAC 충돌',
        hopDepth: 2,
        parentIp: '10.0.10.2',
      }),
      makeNode({
        ip: '10.0.10.40',
        label: 'Healthy-Host',
        hopDepth: 2,
        parentIp: '10.0.10.2',
        latencyMs: 4,
      }),
    ],
    edges: [
      { id: 'e-gw-sw', fromIp: '10.0.10.1', toIp: '10.0.10.2', relation: 'switch_to_switch' },
      { id: 'e-sw-20', fromIp: '10.0.10.2', toIp: '10.0.10.20', relation: 'physical_port' },
      { id: 'e-sw-30', fromIp: '10.0.10.2', toIp: '10.0.10.30', relation: 'physical_port' },
      { id: 'e-sw-40', fromIp: '10.0.10.2', toIp: '10.0.10.40', relation: 'physical_port' },
    ],
  };

  const results: Record<string, ScanResult> = {
    '10.0.10.1': { ip: '10.0.10.1', status: 'active' },
    '10.0.10.2': { ip: '10.0.10.2', status: 'active' },
    '10.0.10.20': { ip: '10.0.10.20', status: 'active', device: { ip: '10.0.10.20', latency: 95 } },
    '10.0.10.30': { ip: '10.0.10.30', status: 'active', device: { ip: '10.0.10.30', latency: 8 } },
    '10.0.10.40': { ip: '10.0.10.40', status: 'active', device: { ip: '10.0.10.40', latency: 4 } },
  };

  const snmpL2Map: SnmpL2MappingResult = {
    switches: [
      {
        switchIp: '10.0.10.2',
        switchName: 'Dist-SW',
        ports: [
          {
            ifIndex: 12,
            portName: 'Gi1/0/12',
            operStatus: 'up',
            inErrors: 9,
            outErrors: 0,
            inDiscards: 0,
            outDiscards: 0,
          },
        ],
      },
    ],
    hostMapByIp: {},
    collectedAt: '2026-12-01T00:00:00.000Z',
  };

  const fault = computeFaultPathHighlightSet({
    graph,
    results,
    snmpL2Map,
    telemetryByIp: {
      '10.0.10.20': [
        { ts: 1, alive: true, latencyMs: 92, source: 'probe' },
        { ts: 2, alive: true, latencyMs: 98, source: 'probe' },
      ],
    },
  });

  // 10.0.10.20 is warning (high latency), 10.0.10.30 is critical (conflict), 10.0.10.2 has SNMP port error (warning)
  assert.ok(fault.warningNodeIds.has('10.0.10.20'));
  assert.ok(fault.criticalNodeIds.has('10.0.10.30'));
  assert.ok(fault.faultNodeIds.has('10.0.10.2'));
  assert.ok(!fault.faultNodeIds.has('10.0.10.40'));

  // Uplink path to GW includes 10.0.10.1 and 10.0.10.2, excluding healthy 10.0.10.40
  assert.ok(fault.pathNodeIds.has('10.0.10.1'));
  assert.ok(!fault.pathNodeIds.has('10.0.10.40'));
  assert.ok(fault.pathEdgeIds.has('e-gw-sw'));
  assert.ok(fault.pathEdgeIds.has('e-sw-20'));
  assert.ok(fault.pathEdgeIds.has('e-sw-30'));
  assert.ok(!fault.pathEdgeIds.has('e-sw-40'));

  // Shared uplink edge e-gw-sw inherits critical severity over warning
  assert.equal(fault.edgeSeverityById.get('e-gw-sw'), 'critical');
  assert.equal(fault.edgeSeverityById.get('e-sw-20'), 'warning');

  // Filter subset mode 'fault_warning' keeps only fault + path nodes
  const subset = computeTopologyFilterSubset(
    graph.nodes,
    graph.gatewayIp,
    'fault_warning',
    fault.faultNodeIds
  );
  const visible = new Set(subset.filteredNodes.map((n) => n.ip));
  assert.ok(visible.has('10.0.10.1'));
  assert.ok(visible.has('10.0.10.30'));
  assert.ok(!visible.has('10.0.10.40'));
});

test('computeTopologyKeyboardMove navigates parent, child, and siblings while skipping hidden nodes', () => {
  const nodes: TopologyNode[] = [
    makeNode({ ip: '10.0.0.1', tier: 'gateway', hopDepth: 0 }),
    makeNode({ ip: '10.0.0.2', tier: 'infra', isSwitch: true, hopDepth: 1, parentIp: '10.0.0.1' }),
    makeNode({ ip: '10.0.0.10', hopDepth: 2, parentIp: '10.0.0.2' }),
    makeNode({ ip: '10.0.0.11', hopDepth: 2, parentIp: '10.0.0.2' }), // hidden
    makeNode({ ip: '10.0.0.12', hopDepth: 2, parentIp: '10.0.0.2' }),
  ];
  const edges = [
    { id: 'e1', fromIp: '10.0.0.1', toIp: '10.0.0.2', relation: 'switch_to_switch' as const },
    { id: 'e2', fromIp: '10.0.0.2', toIp: '10.0.0.10', relation: 'physical_port' as const },
    { id: 'e3', fromIp: '10.0.0.2', toIp: '10.0.0.11', relation: 'physical_port' as const },
    { id: 'e4', fromIp: '10.0.0.2', toIp: '10.0.0.12', relation: 'physical_port' as const },
  ];
  const posMap = new Map([
    ['10.0.0.1', { x: 300, y: 100 }],
    ['10.0.0.2', { x: 300, y: 240 }],
    ['10.0.0.10', { x: 150, y: 400 }],
    ['10.0.0.11', { x: 300, y: 400 }],
    ['10.0.0.12', { x: 450, y: 400 }],
  ]);
  const hiddenNodeIps = new Set(['10.0.0.11']);

  // No current selection -> gateway
  assert.equal(
    computeTopologyKeyboardMove({
      currentIp: null,
      key: 'ArrowDown',
      nodes,
      edges,
      posMap,
      hiddenNodeIps,
      gatewayIp: '10.0.0.1',
    }),
    '10.0.0.1'
  );

  // Down from gateway -> switch -> first visible child
  assert.equal(
    computeTopologyKeyboardMove({
      currentIp: '10.0.0.1',
      key: 'ArrowDown',
      nodes,
      edges,
      posMap,
      hiddenNodeIps,
    }),
    '10.0.0.2'
  );
  assert.equal(
    computeTopologyKeyboardMove({
      currentIp: '10.0.0.2',
      key: 'ArrowDown',
      nodes,
      edges,
      posMap,
      hiddenNodeIps,
    }),
    '10.0.0.10'
  );

  // Right from 10.0.0.10 skips hidden 10.0.0.11 and lands on 10.0.0.12
  assert.equal(
    computeTopologyKeyboardMove({
      currentIp: '10.0.0.10',
      key: 'ArrowRight',
      nodes,
      edges,
      posMap,
      hiddenNodeIps,
    }),
    '10.0.0.12'
  );

  // Left from 10.0.0.10 wraps around to 10.0.0.12
  assert.equal(
    computeTopologyKeyboardMove({
      currentIp: '10.0.0.10',
      key: 'ArrowLeft',
      nodes,
      edges,
      posMap,
      hiddenNodeIps,
    }),
    '10.0.0.12'
  );

  // Up from child -> parent switch
  assert.equal(
    computeTopologyKeyboardMove({
      currentIp: '10.0.0.12',
      key: 'ArrowUp',
      nodes,
      edges,
      posMap,
      hiddenNodeIps,
    }),
    '10.0.0.2'
  );
});

test('computeGridTableKeyboardStep handles 16-column grid, 1-column table, Home/End, and clamping', () => {
  const ips = Array.from({ length: 40 }, (_, i) => `192.168.1.${i + 1}`);

  // Grid mode 16 columns
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: null, key: 'ArrowRight', visibleIps: ips, mode: 'grid' }),
    '192.168.1.1'
  );
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.1', key: 'ArrowRight', visibleIps: ips, mode: 'grid' }),
    '192.168.1.2'
  );
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.2', key: 'ArrowDown', visibleIps: ips, mode: 'grid' }),
    '192.168.1.18'
  );
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.18', key: 'ArrowUp', visibleIps: ips, mode: 'grid' }),
    '192.168.1.2'
  );
  // Clamping at boundaries
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.1', key: 'ArrowLeft', visibleIps: ips, mode: 'grid' }),
    '192.168.1.1'
  );
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.35', key: 'ArrowDown', visibleIps: ips, mode: 'grid' }),
    '192.168.1.40'
  );

  // Table mode 1 column
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.5', key: 'ArrowDown', visibleIps: ips, mode: 'table' }),
    '192.168.1.6'
  );
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.5', key: 'ArrowUp', visibleIps: ips, mode: 'table' }),
    '192.168.1.4'
  );
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.5', key: 'End', visibleIps: ips, mode: 'table' }),
    '192.168.1.40'
  );
  assert.equal(
    computeGridTableKeyboardStep({ currentIp: '192.168.1.40', key: 'Home', visibleIps: ips, mode: 'table' }),
    '192.168.1.1'
  );
});
