import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectManagedSwitchCandidates,
  filterAutoPollableSwitchCandidates,
  SnmpVaultEntrySummary,
} from '../commercial/frontend/services/snmpService';
import { buildClientTopologyGraph } from '../services/topologyGraphBuilder';
import { summarizeNpcapStatus } from '../services/nativeModulesService';
import { NativeModulesStatus, ScanResult, SnmpL2MappingResult } from '../types';

function makeActiveScan(ip: string, overrides: Partial<NonNullable<ScanResult['device']>>): ScanResult {
  return {
    ip,
    status: 'active',
    latencyMs: 3,
    missCount: 0,
    device: {
      ip,
      mac: '00:11:22:33:44:55',
      hostname: ip,
      vendor: 'Unknown',
      openPorts: [],
      ...overrides,
    },
  };
}

test('detectManagedSwitchCandidates prioritizes UDP 161 SNMP fingerprints even without HTTP/SSH', () => {
  const results: Record<string, ScanResult> = {
    '192.168.10.2': makeActiveScan('192.168.10.2', {
      hostname: 'CORE-DASAN',
      vendor: 'Dasan Networks',
      udp161Open: true,
      snmpAuthStatus: 'matched',
      snmpSysObjectId: '1.3.6.1.4.1.6296.1.1',
      snmpSysDescr: 'DASAN V5824G L2 Switch',
    }),
    '192.168.10.45': makeActiveScan('192.168.10.45', {
      hostname: 'ACCESS-SNMPV3',
      vendor: 'HPE',
      udp161Open: true,
      snmpAuthStatus: 'auth_required',
      snmpSysDescr: 'ProCurve J9776A 2530-24G',
    }),
    '192.168.10.120': makeActiveScan('192.168.10.120', {
      hostname: 'WORKSTATION-PC',
      vendor: 'Intel Corporate',
      openPorts: [445],
    }),
  };

  const candidates = detectManagedSwitchCandidates(results);
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].ip, '192.168.10.2');
  assert.equal(candidates[0].snmpAuthStatus, 'matched');
  assert.equal(candidates[0].confidence, 'high');
  assert.equal(candidates[1].ip, '192.168.10.45');
  assert.equal(candidates[1].snmpAuthStatus, 'auth_required');
  assert.equal(candidates[1].confidence, 'high');
});

test('filterAutoPollableSwitchCandidates polls matched and vaulted switches while skipping unvaulted auth_required', () => {
  const results: Record<string, ScanResult> = {
    '10.0.0.10': makeActiveScan('10.0.0.10', {
      hostname: 'SW-PUBLIC',
      udp161Open: true,
      snmpAuthStatus: 'matched',
      snmpSysObjectId: '1.3.6.1.4.1.9.1.1',
    }),
    '10.0.0.11': makeActiveScan('10.0.0.11', {
      hostname: 'SW-VAULTED',
      udp161Open: true,
      snmpAuthStatus: 'auth_required',
      snmpSysDescr: 'Aruba Switch',
    }),
    '10.0.0.12': makeActiveScan('10.0.0.12', {
      hostname: 'SW-LOCKED-NO-VAULT',
      udp161Open: true,
      snmpAuthStatus: 'auth_required',
      snmpSysDescr: 'Cisco Catalyst',
    }),
    '10.0.0.13': makeActiveScan('10.0.0.13', {
      hostname: 'SW-PUBLIC-2',
      udp161Open: true,
      snmpAuthStatus: 'matched',
      snmpSysObjectId: '1.3.6.1.4.1.11.2.1',
    }),
  };

  const vault: SnmpVaultEntrySummary[] = [
    {
      ip: '10.0.0.11',
      name: 'SW-VAULTED',
      version: 'v3',
      hasCredential: true,
      updatedAtMs: Date.now(),
    },
  ];

  const pollable = filterAutoPollableSwitchCandidates(results, vault, 2);
  assert.equal(pollable.length, 2);
  // Vaulted switch gets priority + score boost, then matched switches; SW-LOCKED-NO-VAULT must be skipped
  const polledIps = pollable.map((c) => c.ip);
  assert.ok(polledIps.includes('10.0.0.11'));
  assert.ok(!polledIps.includes('10.0.0.12'));
  assert.equal(pollable[0]?.ip, '10.0.0.11');
  assert.equal(pollable[0]?.version, 'v3');
  assert.equal(pollable[0]?.community, '');
});

test('buildClientTopologyGraph elevates UDP 161 switches and synthesizes dummy hubs for single or multi-host suspect ports', () => {
  const results: Record<string, ScanResult> = {
    '192.168.5.1': makeActiveScan('192.168.5.1', {
      hostname: 'GW-ROUTER',
      vendor: 'Cisco Systems',
      mac: 'AA:AA:AA:00:00:01',
    }),
    '192.168.5.20': makeActiveScan('192.168.5.20', {
      hostname: 'SW-FLOOR2',
      vendor: 'Realtek Semiconductor', // Misleading OUI overridden by UDP 161 sysObjectID
      mac: 'AA:AA:AA:00:00:20',
      udp161Open: true,
      snmpAuthStatus: 'matched',
      snmpSysObjectId: '1.3.6.1.4.1.6296.1.10',
    }),
    '192.168.5.50': makeActiveScan('192.168.5.50', {
      hostname: 'DESK-PC-1',
      vendor: 'Dell Inc.',
      mac: 'BB:BB:BB:00:00:50',
    }),
  };

  const snmpL2Map: SnmpL2MappingResult = {
    success: true,
    switches: [
      {
        switchIp: '192.168.5.20',
        switchName: 'SW-FLOOR2',
        vendor: 'Dasan Networks',
        ports: [
          {
            portName: 'Gi0/8',
            macCount: 4, // 3 un-pinged/hidden devices + 1 visible PC behind an unmanaged desktop hub
            isUnmanagedHubSuspect: true,
            isTrunk: false,
            operUp: true,
          },
        ],
      },
    ],
    mappings: [
      {
        ip: '192.168.5.50',
        mac: 'BB:BB:BB:00:00:50',
        switchIp: '192.168.5.20',
        switchName: 'SW-FLOOR2',
        portName: 'Gi0/8',
        isUnmanagedHubSuspect: true,
      },
    ],
    uplinks: [],
    hostMapByIp: {
      '192.168.5.50': {
        ip: '192.168.5.50',
        mac: 'BB:BB:BB:00:00:50',
        switchIp: '192.168.5.20',
        switchName: 'SW-FLOOR2',
        portName: 'Gi0/8',
        isUnmanagedHubSuspect: true,
      },
    },
    scannedAt: Date.now(),
  };

  const graph = buildClientTopologyGraph({
    config: { subnet: '192.168.5', start: 1, end: 254, timeout: 800 },
    results,
    detectedConflicts: new Map(),
    detectedIntruders: [],
    softTrustedDevices: [],
    aliases: {},
    snmpL2Map,
  });

  const swNode = graph.nodes.find((n) => n.ip === '192.168.5.20');
  assert.ok(swNode);
  assert.equal(swNode.isSwitch, true);
  assert.equal(swNode.tier, 'infra');

  const dummyHub = graph.nodes.find((n) => n.isUnmanagedHub);
  assert.ok(dummyHub, 'expected dummy hub virtual node to be synthesized');
  assert.equal(dummyHub.attachedDeviceCount, 4);

  const pcNode = graph.nodes.find((n) => n.ip === '192.168.5.50');
  assert.ok(pcNode);
  assert.equal(pcNode.parentIp, dummyHub.id);
});

test('summarizeNpcapStatus classifies active, installed_inactive, not_installed fallbacks, and non_windows cleanly', () => {
  const base: NativeModulesStatus = {
    platform: 'windows',
    probeEngine: true,
    portIocp: true,
    discovery: true,
    ouiTrie: true,
    bannerGrabber: true,
    pcapAnalyzer: true,
    fingerprintEngine: true,
    topologyGuard: true,
    npcapLoaded: false,
    npcapInstalled: false,
    npcapDriverVersion: '',
    npcapInstallMode: 'not_installed',
    npcapServiceState: 'not_registered',
    isAdmin: false,
    pktmonAvailable: true,
    activeCaptureBackend: 'driverless_limited',
    l2CaptureReady: false,
  };

  const sElevate = summarizeNpcapStatus(base);
  assert.equal(sElevate.driverState, 'not_installed');
  assert.equal(sElevate.versionLabel, '');
  assert.equal(sElevate.fallbackMode, 'elevate_pktmon');

  const sPktmon = summarizeNpcapStatus({
    ...base,
    isAdmin: true,
    activeCaptureBackend: 'builtin_pktmon',
    l2CaptureReady: true,
  });
  assert.equal(sPktmon.driverState, 'not_installed');
  assert.equal(sPktmon.fallbackMode, 'pktmon_active');

  const sInstalledStopped = summarizeNpcapStatus({
    ...base,
    npcapInstalled: true,
    npcapDriverVersion: '1.80',
    npcapInstallMode: 'winpcap_compat',
    npcapServiceState: 'stopped',
  });
  assert.equal(sInstalledStopped.driverState, 'installed_inactive');
  assert.equal(sInstalledStopped.versionLabel, 'v1.80');
  assert.equal(sInstalledStopped.fallbackMode, 'elevate_pktmon');

  const sActive = summarizeNpcapStatus({
    ...base,
    npcapInstalled: true,
    npcapLoaded: true,
    npcapDriverVersion: 'v1.80',
    npcapInstallMode: 'winpcap_compat',
    npcapServiceState: 'running',
    activeCaptureBackend: 'npcap',
    l2CaptureReady: true,
  });
  assert.equal(sActive.driverState, 'active');
  assert.equal(sActive.versionLabel, 'v1.80');
  assert.equal(sActive.fallbackMode, 'npcap_raw');

  const sLinux = summarizeNpcapStatus({
    ...base,
    platform: 'linux',
    pktmonAvailable: false,
    isAdmin: true,
    activeCaptureBackend: 'linux_raw',
    l2CaptureReady: true,
  });
  assert.equal(sLinux.driverState, 'non_windows');
  assert.equal(sLinux.fallbackMode, 'linux_raw');
});

