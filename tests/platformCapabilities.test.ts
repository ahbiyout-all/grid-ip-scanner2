import assert from 'node:assert/strict';
import test from 'node:test';
import { resolvePlatformCapabilities } from '../services/platformCapabilities';

test('resolvePlatformCapabilities disables desktop-only features on Android native', () => {
  const caps = resolvePlatformCapabilities({
    isAndroidNative: true,
    isElectron: false,
    goEngineAlive: true,
    nativeModules: {
      platform: 'android',
      androidNative: true,
      l2CaptureReady: false,
      npcapInstalled: false,
      pktmonAvailable: false,
    },
  });

  assert.equal(caps.runtime, 'android');
  assert.equal(caps.isAndroidNative, true);
  assert.equal(caps.isDesktopNative, false);
  assert.equal(caps.supportsNativeModulesModal, false);
  assert.equal(caps.supportsSystemTray, false);
  assert.equal(caps.supportsWindowsService, false);
  assert.equal(caps.supportsL2PassiveCapture, false);
  assert.equal(caps.supportsAdminElevation, false);
  assert.equal(caps.supportsRawPacketCapture, false);
});

test('resolvePlatformCapabilities detects Android from nativeModules status alone', () => {
  const caps = resolvePlatformCapabilities({
    nativeModules: {
      platform: 'android',
      androidNative: true,
      l2CaptureReady: false,
      npcapInstalled: false,
      pktmonAvailable: false,
    },
  });

  assert.equal(caps.runtime, 'android');
  assert.equal(caps.supportsL2PassiveCapture, false);
});

test('resolvePlatformCapabilities enables desktop features on Go/Electron desktop runtime', () => {
  const caps = resolvePlatformCapabilities({
    isAndroidNative: false,
    isElectron: true,
    goEngineAlive: true,
  });

  assert.equal(caps.runtime, 'desktop');
  assert.equal(caps.isDesktopNative, true);
  assert.equal(caps.isElectron, true);
  assert.equal(caps.supportsNativeModulesModal, true);
  assert.equal(caps.supportsSystemTray, true);
  assert.equal(caps.supportsWindowsService, true);
  assert.equal(caps.supportsL2PassiveCapture, true);
  assert.equal(caps.supportsAdminElevation, true);
  assert.equal(caps.supportsRawPacketCapture, true);
});

test('resolvePlatformCapabilities resolves web runtime when neither Android nor desktop engine is active', () => {
  const caps = resolvePlatformCapabilities({
    isAndroidNative: false,
    isElectron: false,
    goEngineAlive: false,
  });

  assert.equal(caps.runtime, 'web');
  assert.equal(caps.isAndroidNative, false);
  assert.equal(caps.isDesktopNative, false);
  assert.equal(caps.supportsL2PassiveCapture, true);
});
