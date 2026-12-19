import test from 'node:test';
import assert from 'node:assert/strict';
import { buildClientTopologyGraph } from '../services/topologyGraphBuilder';
import {
  discoverUnmanagedHubCandidates,
  loadAllUnmanagedHubPlacements,
  loadUnmanagedHubPlacements,
  saveUnmanagedHubPlacements,
  upsertUnmanagedHubPlacement,
  removeUnmanagedHubPlacement,
  UNMANAGED_HUB_STORAGE_KEY,
} from '../services/unmanagedHubDiscovery';
import {
  LocalAttachmentInfo,
  NativeUnmanagedHubProbeResult,
  ScanResult,
  SnmpL2MappingResult,
  UnmanagedHubPlacement,
} from '../types';
import { ConflictInfo } from '../services/conflictDetector';

function makeScan(ip: string, overrides: Partial<NonNullable<ScanResult['device']>> = {}): ScanResult {
  return {
    ip,
    status: 'active',
    missCount: 0,
    device: {
      ip,
      mac: '00:11:22:33:44:55',
      hostname: ip,
      vendor: 'Unknown',
      latency: 3,
      openPorts: [],
      ...overrides,
    },
  };
}

test('buildClientTopologyGraph honors localAttachment.viaUnmanagedHub even for a single local host', () => {
  const results: Record<string, ScanResult> = {
    '192.168.20.1': makeScan('192.168.20.1', { hostname: 'GW', vendor: 'Cisco Systems', mac: 'AA:AA:AA:00:00:01' }),
    '192.168.20.2': makeScan('192.168.20.2', {
      hostname: 'SW-ACCESS-1',
      vendor: 'Aruba',
      mac: 'AA:AA:AA:00:00:02',
      udp161Open: true,
    }),
    '192.168.20.55': makeScan('192.168.20.55', {
      hostname: 'WORK-PC',
      vendor: 'Dell Inc.',
      mac: 'CC:CC:CC:00:00:55',
    }),
  };

  const localAttachment: LocalAttachmentInfo = {
    source: 'lldp_passive',
    hubName: 'SW-ACCESS-1',
    hubIp: '192.168.20.2',
    hubVendor: 'Aruba',
    portName: 'Gi1/0/4',
    viaUnmanagedHub: true,
    observedAtMs: Date.now(),
  };

  const graph = buildClientTopologyGraph({
    config: { subnet: '192.168.20', start: 1, end: 254, timeout: 800 },
    results,
    detectedConflicts: new Map(),
    detectedIntruders: [],
    softTrustedDevices: [],
    aliases: {},
    localIpInfo: { ip: '192.168.20.55', subnet: '192.168.20' },
    localMacs: ['CC:CC:CC:00:00:55'],
    localAttachment,
  });

  const hub = graph.nodes.find((n) => n.isUnmanagedHub);
  assert.ok(hub, 'expected passive viaUnmanagedHub virtual node to be synthesized');
  assert.equal(hub.parentSwitchIp, '192.168.20.2');
  assert.equal(hub.hubPortName, 'Gi1/0/4');

  const localPc = graph.nodes.find((n) => n.ip === '192.168.20.55');
  assert.ok(localPc);
  assert.equal(localPc.parentIp, hub.id);
});

test('buildClientTopologyGraph synthesizes zero-scanned-host suspect hub port and cross-matches FDB MACs', () => {
  const results: Record<string, ScanResult> = {
    '10.10.0.1': makeScan('10.10.0.1', { hostname: 'GW', mac: '00:00:5E:00:01:01' }),
    '10.10.0.10': makeScan('10.10.0.10', { hostname: 'SW-01', udp161Open: true, mac: '00:1A:2B:00:00:10' }),
    '10.10.0.88': makeScan('10.10.0.88', { hostname: 'LAB-HOST', mac: 'DD:EE:FF:00:00:88' }),
  };

  const snmpL2Map: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: Date.now(),
    switches: [
      {
        switchIp: '10.10.0.10',
        sysName: 'SW-01',
        totalPorts: 24,
        mappedMacCount: 1,
        uplinkPorts: ['Gi0/24'],
        lldpNeighbors: [],
        durationMs: 120,
        ports: [
          {
            portName: 'Gi0/5',
            operStatus: 'up',
            speedMbps: 100,
            isTrunk: false,
            isUplink: false,
            hasLldpNeighbor: false,
            isUnmanagedHubSuspect: true,
            macCount: 5,
          },
          {
            portName: 'Gi0/12',
            operStatus: 'up',
            speedMbps: 1000,
            isTrunk: false,
            isUplink: false,
            hasLldpNeighbor: false,
            isUnmanagedHubSuspect: false,
            macCount: 1,
          },
        ],
        fdbEntries: [
          {
            mac: 'DD:EE:FF:00:00:88',
            switchIp: '10.10.0.10',
            switchName: 'SW-01',
            ifIndex: 12,
            portName: 'Gi0/12',
            operStatus: 'up',
            macCountOnPort: 1,
            isUplink: false,
            hasLldpNeighbor: false,
            isUnmanagedHubSuspect: false,
          },
        ],
      },
    ],
    mappings: [],
    hostMapByIp: {},
  };

  const graph = buildClientTopologyGraph({
    config: { subnet: '10.10.0', start: 1, end: 254, timeout: 800 },
    results,
    detectedConflicts: new Map(),
    detectedIntruders: [],
    softTrustedDevices: [],
    aliases: {},
    snmpL2Map,
  });

  const silentHub = graph.nodes.find((n) => n.isUnmanagedHub && n.hubPortName === 'Gi0/5');
  assert.ok(silentHub, 'expected zero-scanned-host suspect port Gi0/5 to appear as dummy hub');
  assert.equal(silentHub.attachedDeviceCount, 5);
  assert.equal(silentHub.parentIp, '10.10.0.10');

  const fdbMatchedHost = graph.nodes.find((n) => n.ip === '10.10.0.88');
  assert.ok(fdbMatchedHost);
  assert.equal(fdbMatchedHost.parentIp, '10.10.0.10');
  assert.equal(fdbMatchedHost.switchPort, 'Gi0/12');
});

test('buildClientTopologyGraph places virtual and promoted unmanaged hubs cleanly in intermediate paths without cycles', () => {
  const results: Record<string, ScanResult> = {
    '192.168.1.1': makeScan('192.168.1.1', { hostname: 'GW-ROUTER', mac: 'AA:00:00:00:00:01' }),
    '192.168.1.2': makeScan('192.168.1.2', {
      hostname: 'TP-LINK-SG108E',
      vendor: 'TP-Link',
      mac: 'AA:00:00:00:00:02',
      openPorts: [80],
    }),
    '192.168.1.30': makeScan('192.168.1.30', {
      hostname: 'PVE-HOST',
      vendor: 'Proxmox',
      mac: 'AA:00:00:00:00:30',
      openPorts: [8006],
    }),
    '192.168.1.31': makeScan('192.168.1.31', {
      hostname: 'GUEST-VM-01',
      vendor: 'QEMU',
      mac: '52:54:00:11:22:31',
      ouiBlockType: 'LAA-VM',
    }),
    '192.168.1.40': makeScan('192.168.1.40', {
      hostname: 'INTRUDER-LAPTOP',
      mac: 'AA:00:00:00:00:40',
    }),
  };

  const placements: UnmanagedHubPlacement[] = [
    {
      id: 'pl-promoted',
      label: '3F Smart Switch (Promoted)',
      parentIp: '192.168.1.1',
      upstreamPort: 'Port 1',
      existingDeviceIp: '192.168.1.2',
      childIps: ['192.168.1.30', '192.168.1.31'],
      speedMbps: 1000,
      source: 'infra_hub_device',
      createdAt: 100,
      updatedAt: 100,
    },
    {
      id: 'pl-virtual',
      label: 'Meeting Room 5-Port Hub',
      // Cycle guard check: parentIp incorrectly listed in childIps; builder must still resolve safely to GW
      parentIp: '192.168.1.40',
      childIps: ['192.168.1.40'],
      speedMbps: 100,
      source: 'manual_intermediate',
      createdAt: 200,
      updatedAt: 200,
    },
  ];

  const conflicts = new Map<string, ConflictInfo>();
  const graph = buildClientTopologyGraph({
    config: { subnet: '192.168.1', start: 1, end: 254, timeout: 800 },
    results,
    detectedConflicts: conflicts,
    detectedIntruders: [{ ip: '192.168.1.40' }],
    softTrustedDevices: [],
    aliases: {},
    customHubPlacements: placements,
  });

  // Promoted real IP hub must appear once with real IP and isUnmanagedHub = true
  const promotedNodes = graph.nodes.filter((n) => n.ip === '192.168.1.2');
  assert.equal(promotedNodes.length, 1);
  assert.equal(promotedNodes[0].isUnmanagedHub, true);
  assert.equal(promotedNodes[0].isCustomUnmanagedHub, true);
  assert.equal(promotedNodes[0].parentIp, '192.168.1.1');

  // Hypervisor -> Hub, VM -> Hypervisor (preserved under same hub!)
  const pveNode = graph.nodes.find((n) => n.ip === '192.168.1.30');
  const vmNode = graph.nodes.find((n) => n.ip === '192.168.1.31');
  assert.equal(pveNode?.parentIp, '192.168.1.2');
  assert.equal(vmNode?.parentIp, '192.168.1.30');

  // Virtual hub cycle safeguard fell back parentIp -> GW and still routed intruder through it with intruder relation
  const vHub = graph.nodes.find((n) => n.ip === 'unmanaged-hub::custom::pl-virtual');
  assert.ok(vHub);
  assert.equal(vHub.parentIp, '192.168.1.1');

  const intruderNode = graph.nodes.find((n) => n.ip === '192.168.1.40');
  assert.equal(intruderNode?.parentIp, vHub.id);
  const intruderEdge = graph.edges.find((e) => e.fromIp === vHub.id && e.toIp === '192.168.1.40');
  assert.equal(intruderEdge?.relation, 'intruder_link');
});

test('discoverUnmanagedHubCandidates combines ARP shared MAC, infra device, and RTT clusters and upserts cleanly', () => {
  const results: Record<string, ScanResult> = {
    '172.16.0.1': makeScan('172.16.0.1', { hostname: 'GW', mac: '00:00:5E:00:01:01', latency: 1 }),
    '172.16.0.15': makeScan('172.16.0.15', {
      hostname: 'NETGEAR-GS108',
      vendor: 'Netgear',
      mac: 'C4:3D:C7:00:00:15',
      openPorts: [80],
      latency: 2,
    }),
    '172.16.0.51': makeScan('172.16.0.51', { hostname: 'CAM-1', mac: 'AA:BB:CC:11:22:33', latency: 4 }),
    '172.16.0.52': makeScan('172.16.0.52', { hostname: 'CAM-2', mac: 'AA:BB:CC:11:22:33', latency: 4 }),
  };

  const nativeProbe: NativeUnmanagedHubProbeResult = {
    success: true,
    probeLatencyMs: 28,
    duplicateMacGroups: [
      { mac: 'AA:BB:CC:11:22:33', ips: ['172.16.0.51', '172.16.0.52'], likelyBridgeOrHub: true },
    ],
    l2AnomalyCount: 0,
    l2SwitchHints: [],
    switchDeviceCandidates: [
      { ip: '172.16.0.15', mac: 'C4:3D:C7:00:00:15', hostname: 'NETGEAR-GS108', vendor: 'Netgear', reason: 'Switching/Hub signature (netgear)' },
    ],
    rttClusters: [],
  };

  const candidates = discoverUnmanagedHubCandidates({
    config: { subnet: '172.16.0', start: 1, end: 254, timeout: 800 },
    results,
    nativeProbe,
    existingPlacements: [],
  });

  const macCand = candidates.find((c) => c.detectedBy === 'arp_shared_mac_probe');
  assert.ok(macCand, 'expected duplicate MAC bridge candidate');
  assert.deepEqual(macCand.childIps, ['172.16.0.51', '172.16.0.52']);

  const swCand = candidates.find((c) => c.detectedBy === 'infra_hub_device');
  assert.ok(swCand, 'expected switching-hub OUI/web candidate');
  assert.equal(swCand.existingDeviceIp, '172.16.0.15');

  // Verify upsert resolves overlapping child claims deterministically and remove clears cleanly
  let list: UnmanagedHubPlacement[] = [];
  list = upsertUnmanagedHubPlacement(list, {
    id: 'h1',
    label: 'Hub 1',
    parentIp: '172.16.0.1',
    childIps: ['172.16.0.51', '172.16.0.52'],
    source: 'manual_intermediate',
    createdAt: 1,
    updatedAt: 1,
  });
  list = upsertUnmanagedHubPlacement(list, {
    id: 'h2',
    label: 'Hub 2',
    parentIp: '172.16.0.1',
    childIps: ['172.16.0.52'],
    source: 'manual_intermediate',
    createdAt: 2,
    updatedAt: 2,
  });
  assert.deepEqual(list.find((p) => p.id === 'h1')?.childIps, ['172.16.0.51']);
  assert.deepEqual(list.find((p) => p.id === 'h2')?.childIps, ['172.16.0.52']);

  list = removeUnmanagedHubPlacement(list, 'h2');
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'h1');
});

test('Scenario TS-1: detects 12-to-24 MAC non-LLDP non-trunk port auto-flagged as uplink and inserts desktop hub', () => {
  const results: Record<string, ScanResult> = {
    '10.0.1.1': makeScan('10.0.1.1', { hostname: 'CORE-GW', mac: '00:00:5E:00:01:01' }),
    '10.0.1.2': makeScan('10.0.1.2', { hostname: 'DIST-SW', udp161Open: true, mac: '00:1A:2B:00:01:02' }),
    '10.0.1.101': makeScan('10.0.1.101', { hostname: 'DESK-1', mac: 'AA:BB:CC:00:01:01' }),
    '10.0.1.102': makeScan('10.0.1.102', { hostname: 'DESK-2', mac: 'AA:BB:CC:00:01:02' }),
    '10.0.1.103': makeScan('10.0.1.103', { hostname: 'DESK-3', mac: 'AA:BB:CC:00:01:03' }),
    '10.0.1.104': makeScan('10.0.1.104', { hostname: 'DESK-4', mac: 'AA:BB:CC:00:01:04' }),
  };

  const snmpL2Map: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: Date.now(),
    switches: [
      {
        switchIp: '10.0.1.2',
        sysName: 'DIST-SW',
        totalPorts: 24,
        mappedMacCount: 14,
        uplinkPorts: ['Gi0/24', 'Gi0/8'],
        lldpNeighbors: [],
        durationMs: 90,
        ports: [
          {
            portName: 'Gi0/24',
            operStatus: 'up',
            speedMbps: 1000,
            isTrunk: true,
            isUplink: true,
            hasLldpNeighbor: true,
            isUnmanagedHubSuspect: false,
            macCount: 40,
          },
          {
            // Auto-marked isUplink due to 12 MACs, but NO LLDP neighbor, NO trunk, and real uplink Gi0/24 exists
            portName: 'Gi0/8',
            alias: 'Sales Desk Hub',
            operStatus: 'up',
            speedMbps: 1000,
            isTrunk: false,
            isUplink: true,
            hasLldpNeighbor: false,
            isUnmanagedHubSuspect: false,
            macCount: 12,
          },
        ],
      },
    ],
    mappings: [],
    hostMapByIp: {
      '10.0.1.101': { ip: '10.0.1.101', mac: 'AA:BB:CC:00:01:01', switchIp: '10.0.1.2', switchName: 'DIST-SW', portName: 'Gi0/8', isUplink: true },
      '10.0.1.102': { ip: '10.0.1.102', mac: 'AA:BB:CC:00:01:02', switchIp: '10.0.1.2', switchName: 'DIST-SW', portName: 'Gi0/8', isUplink: true },
      '10.0.1.103': { ip: '10.0.1.103', mac: 'AA:BB:CC:00:01:03', switchIp: '10.0.1.2', switchName: 'DIST-SW', portName: 'Gi0/8', isUplink: true },
      '10.0.1.104': { ip: '10.0.1.104', mac: 'AA:BB:CC:00:01:04', switchIp: '10.0.1.2', switchName: 'DIST-SW', portName: 'Gi0/8', isUplink: true },
    },
  };

  const graph = buildClientTopologyGraph({
    config: { subnet: '10.0.1', start: 1, end: 254, timeout: 800 },
    results,
    detectedConflicts: new Map(),
    detectedIntruders: [],
    softTrustedDevices: [],
    aliases: {},
    snmpL2Map,
  });

  const desktopHub = graph.nodes.find((n) => n.isUnmanagedHub && n.hubPortName === 'Gi0/8');
  assert.ok(desktopHub, 'expected 12-MAC non-LLDP non-trunk port to synthesize desktop unmanaged hub');
  assert.equal(desktopHub.label, 'Hub · Sales Desk Hub');
  assert.equal(desktopHub.attachedDeviceCount, 12);
  assert.equal(desktopHub.parentIp, '10.0.1.2');

  for (const deskIp of ['10.0.1.101', '10.0.1.102', '10.0.1.103', '10.0.1.104']) {
    const node = graph.nodes.find((n) => n.ip === deskIp);
    assert.equal(node?.parentIp, desktopHub.id, `${deskIp} must attach under desktop hub`);
  }
});

test('Scenario TS-2: chains multi-hop custom unmanaged hubs (GW -> Virtual Hub A -> Promoted Hub B -> Conflict/SoftTrust hosts)', () => {
  const results: Record<string, ScanResult> = {
    '192.168.30.1': makeScan('192.168.30.1', { hostname: 'GW', mac: '00:00:5E:00:30:01' }),
    '192.168.30.20': makeScan('192.168.30.20', {
      hostname: 'DLINK-DGS1100',
      vendor: 'D-Link',
      mac: '00:1B:11:00:30:20',
      openPorts: [80],
    }),
    '192.168.30.50': makeScan('192.168.30.50', { hostname: 'DUP-HOST', mac: 'CC:DD:EE:00:30:50' }),
    '192.168.30.51': makeScan('192.168.30.51', { hostname: 'GRACE-HOST', mac: '02:DD:EE:00:30:51' }),
  };

  const placements: UnmanagedHubPlacement[] = [
    {
      id: 'hub-a',
      label: 'Rack Trunk Dummy Hub',
      parentIp: '192.168.30.1',
      upstreamPort: 'ETH-1',
      childIps: ['192.168.30.20'],
      speedMbps: 1000,
      source: 'manual_intermediate',
      createdAt: 10,
      updatedAt: 10,
    },
    {
      id: 'hub-b',
      label: 'D-Link Bench Hub',
      parentIp: 'unmanaged-hub::custom::hub-a',
      existingDeviceIp: '192.168.30.20',
      upstreamPort: 'Port 5',
      childIps: ['192.168.30.50', '192.168.30.51'],
      speedMbps: 100,
      source: 'infra_hub_device',
      createdAt: 20,
      updatedAt: 20,
    },
  ];

  const conflicts = new Map<string, ConflictInfo>([
    [
      '192.168.30.50',
      {
        ip: '192.168.30.50',
        mac: 'CC:DD:EE:00:30:99',
        severity: 'conflict',
        category: 'ip_takeover',
        isGatewayProxyArp: false,
        isAlert: true,
        reason: 'IP conflict behind bench hub',
      },
    ],
  ]);

  const graph = buildClientTopologyGraph({
    config: { subnet: '192.168.30', start: 1, end: 254, timeout: 800 },
    results,
    detectedConflicts: conflicts,
    detectedIntruders: [],
    softTrustedDevices: [{ ip: '192.168.30.51', similarityScore: 91 }],
    aliases: {},
    customHubPlacements: placements,
  });

  const gw = graph.nodes.find((n) => n.ip === '192.168.30.1');
  const hubA = graph.nodes.find((n) => n.ip === 'unmanaged-hub::custom::hub-a');
  const hubB = graph.nodes.find((n) => n.ip === '192.168.30.20');
  const dupHost = graph.nodes.find((n) => n.ip === '192.168.30.50');
  const graceHost = graph.nodes.find((n) => n.ip === '192.168.30.51');

  assert.equal(gw?.hopDepth, 0);
  assert.equal(hubA?.hopDepth, 1);
  assert.equal(hubA?.parentIp, '192.168.30.1');
  assert.equal(hubB?.hopDepth, 2);
  assert.equal(hubB?.parentIp, 'unmanaged-hub::custom::hub-a');
  assert.equal(dupHost?.hopDepth, 3);
  assert.equal(dupHost?.parentIp, '192.168.30.20');
  assert.equal(graceHost?.hopDepth, 3);
  assert.equal(graceHost?.parentIp, '192.168.30.20');

  const conflictEdge = graph.edges.find((e) => e.toIp === '192.168.30.50');
  const softTrustEdge = graph.edges.find((e) => e.toIp === '192.168.30.51');
  assert.equal(conflictEdge?.relation, 'conflict_alert');
  assert.equal(softTrustEdge?.relation, 'soft_trust_link');
});

test('Scenario TS-3: discoverUnmanagedHubCandidates ranks 5 signals deterministically and suppresses placed items', () => {
  const results: Record<string, ScanResult> = {
    '192.168.40.1': makeScan('192.168.40.1', { hostname: 'GW', mac: '00:00:5E:00:40:01', latency: 1 }),
    '192.168.40.2': makeScan('192.168.40.2', { hostname: 'CORE-SW', udp161Open: true, mac: '00:1A:2B:00:40:02' }),
    // Promotable non-SNMP hardware
    '192.168.40.12': makeScan('192.168.40.12', { hostname: 'EFM-SW800', vendor: 'EFM Networks', mac: '88:36:6C:00:40:12', openPorts: [80] }),
    // LAA-VM should be excluded from shared MAC probe
    '192.168.40.21': makeScan('192.168.40.21', { hostname: 'VM-1', ouiBlockType: 'LAA-VM', mac: '52:54:00:00:40:21' }),
    '192.168.40.22': makeScan('192.168.40.22', { hostname: 'VM-2', ouiBlockType: 'LAA-VM', mac: '52:54:00:00:40:21' }),
    // Genuine shared non-gateway bridge MAC
    '192.168.40.31': makeScan('192.168.40.31', { hostname: 'DEV-A', mac: '11:22:33:44:55:66', latency: 2 }),
    '192.168.40.32': makeScan('192.168.40.32', { hostname: 'DEV-B', mac: '11:22:33:44:55:66', latency: 2 }),
    // Passive L2 local PC
    '192.168.40.55': makeScan('192.168.40.55', { hostname: 'LOCAL-PC', mac: '00:22:33:00:40:55', latency: 3 }),
    // RTT cluster endpoints
    '192.168.40.71': makeScan('192.168.40.71', { hostname: 'FAR-1', mac: '00:22:33:00:40:71', latency: 14 }),
    '192.168.40.72': makeScan('192.168.40.72', { hostname: 'FAR-2', mac: '00:22:33:00:40:72', latency: 15 }),
    '192.168.40.73': makeScan('192.168.40.73', { hostname: 'FAR-3', mac: '00:22:33:00:40:73', latency: 16 }),
  };

  const snmpL2Map: SnmpL2MappingResult = {
    success: true,
    mappedAtMs: Date.now(),
    switches: [
      {
        switchIp: '192.168.40.2',
        sysName: 'CORE-SW',
        totalPorts: 24,
        mappedMacCount: 3,
        uplinkPorts: ['Gi0/24'],
        lldpNeighbors: [],
        durationMs: 80,
        ports: [
          {
            portName: 'Gi0/6',
            operStatus: 'up',
            speedMbps: 100,
            isTrunk: false,
            isUplink: false,
            hasLldpNeighbor: false,
            isUnmanagedHubSuspect: true,
            macCount: 4,
          },
        ],
      },
    ],
    mappings: [],
    hostMapByIp: {
      '192.168.40.31': { ip: '192.168.40.31', mac: '11:22:33:44:55:66', switchIp: '192.168.40.2', switchName: 'CORE-SW', portName: 'Gi0/6' },
      '192.168.40.32': { ip: '192.168.40.32', mac: '11:22:33:44:55:66', switchIp: '192.168.40.2', switchName: 'CORE-SW', portName: 'Gi0/6' },
    },
  };

  const localAttachment: LocalAttachmentInfo = {
    source: 'lldp_passive',
    hubName: 'CORE-SW',
    hubIp: '192.168.40.2',
    portName: 'Gi0/9',
    adapterIp: '192.168.40.55',
    viaUnmanagedHub: true,
    observedAtMs: Date.now(),
  };

  const nativeProbe: NativeUnmanagedHubProbeResult = {
    success: true,
    probeLatencyMs: 12,
    duplicateMacGroups: [],
    l2AnomalyCount: 0,
    l2SwitchHints: [],
    switchDeviceCandidates: [],
    rttClusters: [{ label: 'RTT 14–16ms segment', minMs: 14, maxMs: 16, IPs: ['192.168.40.71', '192.168.40.72', '192.168.40.73'] }],
  } as unknown as NativeUnmanagedHubProbeResult;

  // Normalize camelCase ips as returned by Go JSON tag `json:"ips"`
  nativeProbe.rttClusters = [{ label: 'RTT 14–16ms segment', minMs: 14, maxMs: 16, ips: ['192.168.40.71', '192.168.40.72', '192.168.40.73'] }];

  const allCands = discoverUnmanagedHubCandidates({
    config: { subnet: '192.168.40', start: 1, end: 254, timeout: 800 },
    results,
    localAttachment,
    snmpL2Map,
    nativeProbe,
    existingPlacements: [],
  });

  // High-confidence candidates ordered strictly before medium-confidence RTT cluster; LAA-VM never triggers shared MAC
  assert.deepEqual(
    allCands.map((c) => c.detectedBy),
    ['snmp_fdb_multi_mac', 'passive_l2_anomaly', 'arp_shared_mac_probe', 'infra_hub_device', 'subnet_segment_probe']
  );

  // Confirm already-placed items are suppressed cleanly
  const placed: UnmanagedHubPlacement[] = [
    {
      id: 'done-1',
      label: 'Confirmed Gi0/6 Hub',
      parentIp: '192.168.40.2',
      upstreamPort: 'Gi0/6',
      childIps: ['192.168.40.31', '192.168.40.32'],
      source: 'snmp_fdb_multi_mac',
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 'done-2',
      label: 'EFM Switch',
      parentIp: '192.168.40.1',
      existingDeviceIp: '192.168.40.12',
      childIps: ['192.168.40.71'],
      source: 'infra_hub_device',
      createdAt: 2,
      updatedAt: 2,
    },
  ];
  const remaining = discoverUnmanagedHubCandidates({
    config: { subnet: '192.168.40', start: 1, end: 254, timeout: 800 },
    results,
    localAttachment,
    snmpL2Map,
    nativeProbe,
    existingPlacements: placed,
  });

  assert.ok(!remaining.some((c) => c.detectedBy === 'snmp_fdb_multi_mac' && c.upstreamPort === 'Gi0/6'));
  assert.ok(!remaining.some((c) => c.detectedBy === 'arp_shared_mac_probe'));
  assert.ok(!remaining.some((c) => c.existingDeviceIp === '192.168.40.12'));
  // Only 2 unplaced RTT hosts remain (< 3 threshold), so noisy RTT cluster also clears automatically
  assert.ok(!remaining.some((c) => c.detectedBy === 'subnet_segment_probe'));
});

test('Scenario TS-4: localStorage persistence isolates scopes, deduplicates child IPs, and clears deleted scopes', () => {
  const store = new Map<string, string>();
  const origWindow = (globalThis as any).window;
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };

  try {
    saveUnmanagedHubPlacements('192.168.1', [
      {
        id: 'hub-1',
        label: 'Lab Hub',
        parentIp: '192.168.1.1',
        childIps: ['192.168.1.10', '192.168.1.10', ''],
        source: 'manual_intermediate',
        createdAt: 100,
        updatedAt: 100,
      },
    ]);
    saveUnmanagedHubPlacements('10.20.0', [
      {
        id: 'hub-2',
        label: 'Server Rack Hub',
        parentIp: '10.20.0.1',
        childIps: ['10.20.0.50'],
        source: 'infra_hub_device',
        createdAt: 200,
        updatedAt: 200,
      },
    ]);

    const scope1 = loadUnmanagedHubPlacements('192.168.1');
    assert.equal(scope1.length, 1);
    assert.deepEqual(scope1[0].childIps, ['192.168.1.10']);

    // Inject malformed item in storage to confirm validation resilience
    const raw = JSON.parse(store.get(UNMANAGED_HUB_STORAGE_KEY)!);
    raw.byScope['192.168.1'].push({ id: '', label: 'broken' });
    store.set(UNMANAGED_HUB_STORAGE_KEY, JSON.stringify(raw));
    assert.equal(loadUnmanagedHubPlacements('192.168.1').length, 1);

    // Clearing scope 1 leaves scope 2 intact
    saveUnmanagedHubPlacements('192.168.1', []);
    assert.equal(loadUnmanagedHubPlacements('192.168.1').length, 0);
    const all = loadAllUnmanagedHubPlacements();
    assert.equal(Object.keys(all).length, 1);
    assert.equal(all['10.20.0'][0].id, 'hub-2');
  } finally {
    (globalThis as any).window = origWindow;
  }
});
