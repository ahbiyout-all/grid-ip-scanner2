import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  applySiteWorkspaceToStorage,
  buildSiteLocationProfile,
  captureLiveSiteWorkspace,
  createBlankSiteWorkspace,
  detectNetworkEnvironmentChange,
  exportSitesBundleJson,
  findBestMatchingSiteLocation,
  loadSiteLocations,
  parseAndValidateSitesBundleJson,
  saveSiteLocations,
  SiteLocationProfile,
  syncConfigToCurrentNetwork,
} from '../../services/siteLocationManager';
import { SiteLocationModal } from '../../components/SiteLocationModal';
import { CATEGORY_OVERRIDE_STORAGE_KEY } from '../../services/deviceCategoryOverrideStore';
import { PORT_LABELS_STORAGE_KEY } from '../../services/portLabelStore';
import { UNMANAGED_HUB_STORAGE_KEY } from '../../services/unmanagedHubDiscovery';
import { TOPOLOGY_LAYOUT_STORAGE_KEY } from '../../services/topologyLayoutStore';
import type { NetworkConfig, ScanResult } from '../../types';

function makeConfig(subnet = '192.168.1', start = 1, end = 254): NetworkConfig {
  return {
    subnet,
    start,
    end,
    timeout: 1500,
  };
}

function makeGatewayScanResults(subnet: string, gwMac: string, hostIp: string): Record<string, ScanResult> {
  return {
    [`${subnet}.1`]: {
      ip: `${subnet}.1`,
      status: 'active',
      device: {
        ip: `${subnet}.1`,
        mac: gwMac,
        vendor: 'Router Vendor',
        hostname: 'gateway-main',
        deviceCategory: 'router',
        latency: 2,
        openPorts: [80, 443],
      },
    },
    [hostIp]: {
      ip: hostIp,
      status: 'active',
      device: {
        ip: hostIp,
        mac: '18:00:40:7F:68:08',
        vendor: 'Host PC',
        hostname: 'field-laptop',
        latency: 1,
        openPorts: [],
      },
    },
  };
}

describe('siteLocationManager & SiteLocationModal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('isolates aliases, trusted devices, category overrides, port labels, hubs, and results between overlapping 192.168.1.0/24 sites', () => {
    const officeCfg = makeConfig('192.168.1');
    const officeResults = makeGatewayScanResults('192.168.1', '18:05:01:10:73:20', '192.168.1.50');

    localStorage.setItem(
      CATEGORY_OVERRIDE_STORAGE_KEY,
      JSON.stringify({ '18:05:01:10:73:20': 'router' })
    );
    localStorage.setItem(
      PORT_LABELS_STORAGE_KEY,
      JSON.stringify({ '192.168.1.2::Gi1/0/1': { switchIp: '192.168.1.2', portName: 'Gi1/0/1', room: '본사 서버실', updatedAtMs: 1000 } })
    );
    localStorage.setItem(
      UNMANAGED_HUB_STORAGE_KEY,
      JSON.stringify({ version: 1, byScope: { '192.168.1': [{ id: 'hub1', label: 'Office Hub', parentIp: '192.168.1.1', childIps: ['192.168.1.50'], detectedBy: 'manual_intermediate', confidence: 'high', createdAt: 1000 }] } })
    );
    localStorage.setItem(
      TOPOLOGY_LAYOUT_STORAGE_KEY,
      JSON.stringify({ version: 1, positionsByLayoutKey: { office: { '192.168.1.1': { x: 100, y: 200 } } }, collapsedParentsByScope: {}, collapsedClustersByScope: {}, updatedAtByLayoutKey: { office: 1000 } })
    );

    const officeWorkspace = captureLiveSiteWorkspace({
      config: officeCfg,
      results: officeResults,
      hasStartedScan: true,
      activeSubnetId: 'prof_192_168_1_1_254',
      subnetProfiles: [],
      snapshots: [],
      baselineSnapshotId: null,
      aliases: {
        '18:05:01:10:73:20': { mac: '18:05:01:10:73:20', ip: '192.168.1.1', nickname: '본사 게이트웨이', notes: 'LG U+', updatedAt: '2026-12-30T00:00:00Z' },
      },
      trustedDevices: new Set(['18:05:01:10:73:20', '192.168.1.1']),
    });

    const officeSite = buildSiteLocationProfile({
      id: 'site_office',
      name: '본사 사무실',
      category: 'office',
      localIpInfo: { ip: '192.168.1.50', subnet: '192.168.1' },
      workspace: officeWorkspace,
    });

    const clientBlank = createBlankSiteWorkspace(makeConfig('192.168.1'));
    clientBlank.aliases = {
      'AA:BB:CC:DD:EE:01': { mac: 'AA:BB:CC:DD:EE:01', ip: '192.168.1.1', nickname: '고객사 A 방화벽', notes: 'Client A', updatedAt: '2026-12-30T00:00:00Z' },
    };
    clientBlank.trustedDevices = ['AA:BB:CC:DD:EE:01'];
    clientBlank.results = makeGatewayScanResults('192.168.1', 'AA:BB:CC:DD:EE:01', '192.168.1.88');
    const clientSite = buildSiteLocationProfile({
      id: 'site_client_a',
      name: '강남 고객사 A',
      category: 'client',
      localIpInfo: { ip: '192.168.1.88', subnet: '192.168.1' },
      workspace: clientBlank,
    });

    expect(saveSiteLocations([officeSite, clientSite])).toBe(true);
    const loaded = loadSiteLocations();
    expect(loaded).toHaveLength(2);

    // Switch to Client A -> verify Office artifacts are completely gone from active stores
    const appliedClient = applySiteWorkspaceToStorage(clientSite.workspace, clientSite.id);
    expect(Object.keys(appliedClient.aliases)).toEqual(['AA:BB:CC:DD:EE:01']);
    expect(appliedClient.results['192.168.1.50'].status).toBe('idle');
    expect(appliedClient.results['192.168.1.88'].status).toBe('active');
    expect(JSON.parse(localStorage.getItem(PORT_LABELS_STORAGE_KEY) || '{}')).toEqual({});
    expect(JSON.parse(localStorage.getItem(CATEGORY_OVERRIDE_STORAGE_KEY) || '{}')).toEqual({});
    expect(JSON.parse(localStorage.getItem('grid_trusted_devices') || '[]')).toEqual(['AA:BB:CC:DD:EE:01']);

    // Switch back to Office -> verify all Office stores restore cleanly
    const appliedOffice = applySiteWorkspaceToStorage(officeSite.workspace, officeSite.id);
    expect(appliedOffice.aliases['18:05:01:10:73:20']?.nickname).toBe('본사 게이트웨이');
    expect(appliedOffice.results['192.168.1.50'].status).toBe('active');
    expect(JSON.parse(localStorage.getItem(PORT_LABELS_STORAGE_KEY) || '{}')).toHaveProperty('192.168.1.2::Gi1/0/1');
    expect(JSON.parse(localStorage.getItem('grid_trusted_devices') || '[]')).toContain('18:05:01:10:73:20');
  });

  it('disambiguates two sites sharing 192.168.1.0/24 using Gateway MAC and detects environment shift', () => {
    const officeResults = makeGatewayScanResults('192.168.1', '18:05:01:10:73:20', '192.168.1.50');
    const clientResults = makeGatewayScanResults('192.168.1', 'AA:BB:CC:DD:EE:FF', '192.168.1.50');

    const officeSite = buildSiteLocationProfile({
      id: 'site_office',
      name: '본사',
      category: 'office',
      localIpInfo: { ip: '192.168.1.50', subnet: '192.168.1' },
      workspace: { ...createBlankSiteWorkspace(makeConfig('192.168.1')), results: officeResults },
    });
    const clientSite = buildSiteLocationProfile({
      id: 'site_client',
      name: '고객사 B',
      category: 'client',
      localIpInfo: { ip: '192.168.1.50', subnet: '192.168.1' },
      workspace: { ...createBlankSiteWorkspace(makeConfig('192.168.1')), results: clientResults },
    });

    const matchClient = findBestMatchingSiteLocation([officeSite, clientSite], {
      currentSubnet: '192.168.1',
      currentLocalIp: '192.168.1.50',
      currentGatewayMac: 'AA:BB:CC:DD:EE:FF',
    });
    expect(matchClient?.site.id).toBe('site_client');
    expect(matchClient?.matchReason).toBe('gateway_mac');

    // Currently active on Office site, but scan sees Client B's gateway MAC on 192.168.1.1 -> must alert!
    const envShift = detectNetworkEnvironmentChange({
      localIpInfo: { ip: '192.168.1.50', subnet: '192.168.1' },
      config: makeConfig('192.168.1'),
      results: clientResults,
      sites: [officeSite, clientSite],
      activeSiteId: 'site_office',
    });
    expect(envShift.changed).toBe(true);
    expect(envShift.matchedSite?.site.id).toBe('site_client');

    // Unknown new subnet shift (moved to 10.20.30.45)
    const unknownMove = detectNetworkEnvironmentChange({
      localIpInfo: { ip: '10.20.30.45', subnet: '10.20.30' },
      config: makeConfig('192.168.1'),
      results: officeResults,
      sites: [officeSite, clientSite],
      activeSiteId: 'site_office',
    });
    expect(unknownMove.changed).toBe(true);
    expect(unknownMove.matchedSite).toBeNull();

    // Respects dismissal signature until network changes again
    const dismissed = detectNetworkEnvironmentChange({
      localIpInfo: { ip: '10.20.30.45', subnet: '10.20.30' },
      config: makeConfig('192.168.1'),
      results: officeResults,
      sites: [officeSite, clientSite],
      activeSiteId: 'site_office',
      dismissedSignature: unknownMove.signature,
    });
    expect(dismissed.changed).toBe(false);

    // Sync config helper aligns to 10.20.30
    const synced = syncConfigToCurrentNetwork(
      makeConfig('192.168.1'),
      { ip: '10.20.30.45', subnet: '10.20.30' },
      { name: 'Wi-Fi', ip: '10.20.30.45', subnet: '10.20.30', cidr: '10.20.30.0/24', status: 'up', type: 'physical', mtu: 1500, flags: [], isDefault: true }
    );
    expect(synced.subnet).toBe('10.20.30');
    expect(synced.start).toBe(1);
    expect(synced.end).toBe(254);
  });

  it('exports & validates JSON bundles while stripping prototype-pollution keys', () => {
    const site = buildSiteLocationProfile({
      id: 'site_branch',
      name: '부산 지사',
      category: 'branch',
      memo: '2층 랙',
      localIpInfo: { ip: '172.16.10.22', subnet: '172.16.10' },
      workspace: createBlankSiteWorkspace(makeConfig('172.16.10')),
    });

    const json = exportSitesBundleJson([site]);
    const injected = json.replace(
      '"name": "부산 지사"',
      '"__proto__": { "polluted": true }, "name": "부산 지사"'
    );

    const parsed = parseAndValidateSitesBundleJson(injected);
    expect(parsed.sites).toHaveLength(1);
    expect(parsed.sites[0].name).toBe('부산 지사');
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect(() => parseAndValidateSitesBundleJson('{"invalid":true}')).toThrow();
  });

  it('renders SiteLocationModal, creates sites, switches sites, syncs subnet, and confirms deletion without window.confirm', () => {
    const siteA: SiteLocationProfile = buildSiteLocationProfile({
      id: 'site_a',
      name: '판교 오피스',
      category: 'office',
      localIpInfo: { ip: '192.168.10.12', subnet: '192.168.10' },
      workspace: createBlankSiteWorkspace(makeConfig('192.168.10')),
    });
    const siteB: SiteLocationProfile = buildSiteLocationProfile({
      id: 'site_b',
      name: '수원 고객사',
      category: 'client',
      localIpInfo: { ip: '192.168.20.55', subnet: '192.168.20' },
      workspace: createBlankSiteWorkspace(makeConfig('192.168.20')),
    });

    const onCreateSite = vi.fn();
    const onSwitchSite = vi.fn();
    const onDeleteSite = vi.fn();
    const onSyncConfigToCurrentNetwork = vi.fn();

    render(
      <SiteLocationModal
        isOpen={true}
        onClose={vi.fn()}
        sites={[siteA, siteB]}
        activeSiteId="site_a"
        localIpInfo={{ ip: '10.10.10.9', subnet: '10.10.10' }}
        activeInterface={null}
        config={makeConfig('192.168.10')}
        results={{}}
        isScanning={false}
        theme="dark"
        lang="ko"
        showToast={vi.fn()}
        onCreateSite={onCreateSite}
        onUpdateSiteMeta={vi.fn()}
        onSaveCurrentToActiveSite={vi.fn()}
        onSwitchSite={onSwitchSite}
        onDeleteSite={onDeleteSite}
        onImportSites={vi.fn()}
        onSyncConfigToCurrentNetwork={onSyncConfigToCurrentNetwork}
      />
    );

    // Sync to current network button visible when detected subnet != config.subnet
    fireEvent.click(screen.getByTestId('site-modal-sync-network-btn'));
    expect(onSyncConfigToCurrentNetwork).toHaveBeenCalledTimes(1);

    // Switch to site_b
    fireEvent.click(screen.getByTestId('site-switch-site_b'));
    expect(onSwitchSite).toHaveBeenCalledWith('site_b');

    // 2-step delete confirmation on site_b
    fireEvent.click(screen.getByTestId('site-delete-site_b'));
    expect(onDeleteSite).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('site-confirm-delete-site_b'));
    expect(onDeleteSite).toHaveBeenCalledWith('site_b');

    // Add new site
    fireEvent.click(screen.getByTestId('site-modal-new-site-btn'));
    fireEvent.change(screen.getByTestId('site-name-input'), {
      target: { value: '대전 현장' },
    });
    fireEvent.submit(screen.getByTestId('site-location-form'));
    expect(onCreateSite).toHaveBeenCalledWith(
      expect.objectContaining({ name: '대전 현장', mode: 'clone' })
    );
  });
});
