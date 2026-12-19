import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialVirtualHubModels,
  evaluateAmbientPortActivity,
  evaluateBlinkPatternLed,
  getBlinkPatternMeta,
  VIRTUAL_BLINK_PATTERNS,
} from '../services/virtualHubCatalog';

describe('virtualHubCatalog', () => {
  it('defines managed 32P+4SFP+, unmanaged 8P dummy hub, and industrial 8P+2SFP models with valid overlay boxes', () => {
    const models = createInitialVirtualHubModels();
    assert.equal(models.length, 3);

    const managed = models.find((m) => m.id === 'managed-32p')!;
    const unmanaged = models.find((m) => m.id === 'unmanaged-8p')!;
    const industrial = models.find((m) => m.id === 'industrial-8p')!;

    assert.equal(managed.managed, true);
    assert.equal(managed.ports.length, 36);
    assert.equal(managed.tdrCapable, true);
    assert.equal(managed.vlanCapable, true);
    assert.equal(managed.lldpCapable, true);
    assert.ok(managed.ports.some((p) => p.isDummyHubSuspect));

    assert.equal(unmanaged.managed, false);
    assert.equal(unmanaged.ports.length, 8);
    assert.equal(unmanaged.tdrCapable, false);
    assert.equal(unmanaged.vlanCapable, false);
    assert.equal(unmanaged.lldpCapable, false);
    assert.equal(unmanaged.snmpVersion, undefined);

    assert.equal(industrial.managed, true);
    assert.equal(industrial.ports.length, 10);
    assert.equal(industrial.vendorPen, 248);

    for (const model of models) {
      const seenIdx = new Set<number>();
      for (const port of model.ports) {
        assert.ok(!seenIdx.has(port.index), `duplicate port index ${port.index} in ${model.id}`);
        seenIdx.add(port.index);
        assert.ok(port.overlay.cx > 0 && port.overlay.cx < 100);
        assert.ok(port.overlay.cy > 0 && port.overlay.cy < 100);
        assert.ok(port.overlay.w > 0 && port.overlay.w < 20);
        assert.ok(port.overlay.h > 0 && port.overlay.h < 30);
      }
    }
  });

  it('evaluates Go-synced blink patterns accurately across ON/OFF phases', () => {
    assert.equal(VIRTUAL_BLINK_PATTERNS.length, 6);

    // double_blink: ON [0,216), OFF [216,396), ON [396,612), OFF [612,1432)
    assert.equal(evaluateBlinkPatternLed('double_blink', 50, 1).on, true);
    assert.equal(evaluateBlinkPatternLed('double_blink', 300, 1).on, false);
    assert.equal(evaluateBlinkPatternLed('double_blink', 450, 1).on, true);
    assert.equal(evaluateBlinkPatternLed('double_blink', 900, 1).on, false);

    // speed multiplier 2x shifts 150ms -> 300ms (OFF gap inside double_blink)
    assert.equal(evaluateBlinkPatternLed('double_blink', 150, 2).on, false);

    // sos_pulse: ON [0,144), OFF [144,364), ON [364,724), OFF [724,944), ON [944,1088), OFF [1088,1988)
    assert.equal(evaluateBlinkPatternLed('sos_pulse', 80, 1).on, true);
    assert.equal(evaluateBlinkPatternLed('sos_pulse', 250, 1).on, false);
    assert.equal(evaluateBlinkPatternLed('sos_pulse', 500, 1).on, true);
    assert.equal(evaluateBlinkPatternLed('sos_pulse', 800, 1).on, false);
    assert.equal(evaluateBlinkPatternLed('sos_pulse', 1000, 1).on, true);
    assert.equal(evaluateBlinkPatternLed('sos_pulse', 1400, 1).on, false);

    // link_solid is always ON
    assert.equal(evaluateBlinkPatternLed('link_solid', 0, 1).on, true);
    assert.equal(evaluateBlinkPatternLed('link_solid', 999, 1).on, true);

    // steady_fast matches metadata cycle
    const fastMeta = getBlinkPatternMeta('steady_fast');
    assert.equal(evaluateBlinkPatternLed('steady_fast', fastMeta.cycleMs + 100, 1).on, true);
    assert.equal(evaluateBlinkPatternLed('steady_fast', 1000, 1).on, false);
  });

  it('toggles ambient activity only on active ports with traffic', () => {
    assert.equal(evaluateAmbientPortActivity(100, 1, 0, 10), false);
    assert.equal(evaluateAmbientPortActivity(100, 1, 1000, 0), false);
    const states = Array.from({ length: 20 }, (_, i) =>
      evaluateAmbientPortActivity(i * 60, 2, 1000, 40)
    );
    assert.ok(states.some((s) => s));
    assert.ok(states.some((s) => !s));
  });
});
