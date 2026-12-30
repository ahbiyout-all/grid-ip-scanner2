import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import IPCell from '../../components/IPCell';
import type { DeviceInfo } from '../../types';

const mockStrings = {
  lang: 'en',
  networkIdentity: 'Identity',
  deviceTypes: {
    generic: 'Generic Node',
  },
};

const baseDevice: DeviceInfo = {
  ip: '192.168.1.42',
  mac: '00:11:22:33:44:55',
  hostname: 'office-ws-01',
  vendor: 'Dell Inc.',
  latency: 45,
  openPorts: [80, 445],
};

describe('IPCell — grid cell rendering & interactions', () => {
  it('renders last octet and triggers onClick and onDoubleClick handlers', () => {
    const onClick = vi.fn();
    const onDoubleClick = vi.fn();

    render(
      <IPCell
        ip="192.168.1.42"
        status="active"
        device={baseDevice}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        isSelected={false}
        theme="dark"
        s={mockStrings}
        lang="en"
        index={41}
      />
    );

    expect(screen.getByText('42')).toBeInTheDocument();
    const cell = document.querySelector('[data-grid-ip="192.168.1.42"]') as HTMLElement;
    expect(cell).toBeTruthy();

    fireEvent.click(cell);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onClick.mock.calls[0][0]).toBe('192.168.1.42');

    fireEvent.doubleClick(cell);
    expect(onDoubleClick).toHaveBeenCalledWith('192.168.1.42', baseDevice);
  });

  it('shows radar pulse overlay while actively scanning', () => {
    render(
      <IPCell
        ip="192.168.1.15"
        status="scanning"
        onClick={vi.fn()}
        isSelected={false}
        theme="dark"
        s={mockStrings}
        lang="en"
        index={14}
      />
    );

    expect(screen.getByTestId('ipcell-radar-pulse')).toBeInTheDocument();
  });

  it('distinguishes genuine IP conflicts from benign Gateway Proxy-ARP sharing', () => {
    const { rerender } = render(
      <IPCell
        ip="192.168.1.50"
        status="active"
        device={baseDevice}
        onClick={vi.fn()}
        isSelected={false}
        theme="dark"
        s={mockStrings}
        lang="en"
        index={49}
        isConflict={true}
        conflictSeverity="conflict"
        conflictDetails="Duplicate MAC detected"
      />
    );

    expect(screen.getByTestId('conflict-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('proxy-arp-badge')).not.toBeInTheDocument();

    rerender(
      <IPCell
        ip="192.168.1.1"
        status="active"
        device={baseDevice}
        onClick={vi.fn()}
        isSelected={false}
        theme="dark"
        s={mockStrings}
        lang="en"
        index={0}
        isConflict={true}
        isGatewayProxyArp={true}
        conflictSeverity="info"
        conflictCategory="proxy_arp_gateway"
      />
    );

    expect(screen.getByTestId('proxy-arp-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('conflict-badge')).not.toBeInTheDocument();
  });

  it('renders diff mode badges cleanly for new, offline, changed, and same states', () => {
    const cases: Array<{ diff: 'new' | 'offline' | 'changed' | 'same'; label: string }> = [
      { diff: 'new', label: 'NEW' },
      { diff: 'offline', label: 'OFF' },
      { diff: 'changed', label: 'CHG' },
      { diff: 'same', label: 'BASE' },
    ];

    for (const c of cases) {
      const { unmount } = render(
        <IPCell
          ip="192.168.1.10"
          status={c.diff === 'offline' ? 'inactive' : 'active'}
          device={c.diff === 'offline' ? undefined : baseDevice}
          baselineDevice={baseDevice}
          diffStatus={c.diff}
          isDiffMode={true}
          onClick={vi.fn()}
          isSelected={false}
          theme="white"
          s={mockStrings}
          lang="en"
          index={9}
        />
      );
      expect(screen.getAllByText(c.label).length).toBeGreaterThanOrEqual(1);
      unmount();
    }
  });

  it('renders YOU marker, intruder/soft-trust badges, heatmap latency, and expanded alias + L2 tag', () => {
    const { rerender } = render(
      <IPCell
        ip="192.168.1.10"
        status="active"
        device={{ ...baseDevice, latency: 45 }}
        onClick={vi.fn()}
        isSelected={false}
        isHost={true}
        isNewIntruder={true}
        isHeatmapMode={true}
        theme="dark"
        s={mockStrings}
        lang="en"
        index={9}
      />
    );

    expect(screen.getByText('YOU')).toBeInTheDocument();
    expect(screen.getByText('🚨NEW')).toBeInTheDocument();
    expect(screen.getAllByText('45ms').length).toBeGreaterThanOrEqual(1);

    rerender(
      <IPCell
        ip="192.168.1.10"
        status="active"
        device={{ ...baseDevice, latency: 120 }}
        missCount={2}
        isSoftTrust={true}
        isExpandedCell={true}
        customNickname="Main Console"
        snmpHostPort="GigabitEthernet1/0/12"
        onClick={vi.fn()}
        isSelected={false}
        theme="dark"
        s={mockStrings}
        lang="en"
        index={9}
        categoryOverride="switch"
      />
    );

    expect(screen.getByText('🛡️SOFT')).toBeInTheDocument();
    expect(screen.getAllByText('Main Console').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Gi1/0/12')).toBeInTheDocument();
    expect(screen.getByText(/Switch\*/)).toBeInTheDocument();
  });
});
