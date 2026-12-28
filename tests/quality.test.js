import test from 'node:test';
import assert from 'node:assert';
import * as Q from '../src/quality.js';

test('RK3588 is the floor: unknown and ARM hardware get the baseline', () => {
  assert.strictEqual(Q.detectTier({}).tier.id, 'rk3588');
  assert.strictEqual(Q.detectTier({ gpuRenderer: 'Mali-G610' }).tier.id, 'rk3588');
  assert.strictEqual(Q.detectTier({ platform: 'Linux aarch64', cores: 8 }).tier.id, 'rk3588');
  assert.strictEqual(Q.detectTier({ platform: 'Android', cores: 8 }).tier.id, 'rk3588');
});

test('Ryzen mini-PC class only when proven; override wins', () => {
  assert.strictEqual(Q.detectTier({ gpuRenderer: 'AMD Radeon 860M' }).tier.id, 'ryzen-mini');
  assert.strictEqual(Q.detectTier({ platform: 'Win32', cores: 16 }).tier.id, 'ryzen-mini');
  assert.strictEqual(Q.detectTier({ override: 'rk3588', gpuRenderer: 'AMD Radeon 860M' }).tier.id, 'rk3588');
  assert.strictEqual(Q.detectTier({ override: 'ryzen-mini' }).tier.id, 'ryzen-mini');
});

test('resolution caps: RK3588 never exceeds 720p internal, Ryzen reaches 1080p+', () => {
  const rk = Q.TIERS['rk3588'], ry = Q.TIERS['ryzen-mini'];
  const a = Q.fitResolution(1920, 1080, rk, 1, 2);
  assert.ok(a.width <= 1280 && a.height <= 720, JSON.stringify(a));
  const b = Q.fitResolution(1920, 1080, ry, 1, 1);
  assert.deepStrictEqual([b.width, b.height], [1920, 1080]);
  const c = Q.fitResolution(1920, 1080, ry, 1.25, 1);
  assert.ok(c.width > 1920, 'supersample headroom');
  const d = Q.fitResolution(800, 450, rk, 0.5, 1);
  assert.deepStrictEqual([d.width, d.height], [400, 225]);
});

test('governor steps scale down under sustained overload, up under headroom, ignores one spike', () => {
  const rk = Q.TIERS['rk3588'];
  const g = new Q.ScaleGovernor(rk);
  g.update(500); // single spike, clamped
  assert.strictEqual(g.scale, rk.scale.start);
  for (let i = 0; i < 400; i++) g.update(33); // sustained 30fps
  assert.strictEqual(g.scale, rk.scale.min);
  const g2 = new Q.ScaleGovernor(Q.TIERS['ryzen-mini']);
  g2.scale = 0.6;
  for (let i = 0; i < 600; i++) g2.update(8); // sustained headroom
  assert.strictEqual(g2.scale, Q.TIERS['ryzen-mini'].scale.max);
  assert.throws(() => g.update(-1), RangeError);
});

test('budget evaluation flags draw/triangle/particle/fps violations', () => {
  const rk = Q.TIERS['rk3588'];
  assert.ok(Q.evaluateBudget(rk, { drawCalls: 90, triangles: 1000, particles: 40, fps: 60 }).ok);
  const bad = Q.evaluateBudget(rk, { drawCalls: 301, triangles: 400000, particles: 2001, fps: 30 });
  assert.strictEqual(bad.ok, false);
  assert.strictEqual(bad.violations.length, 4);
});

test('tier numbers match the shared estate baseline contract', () => {
  const rk = Q.TIERS['rk3588'], ry = Q.TIERS['ryzen-mini'];
  assert.deepStrictEqual(
    [rk.targetFps, rk.maxInternalWidth, rk.maxInternalHeight, rk.maxDrawCalls, rk.maxTriangles, rk.shadowMapSize],
    [60, 1280, 720, 300, 350000, 512]);
  assert.deepStrictEqual(
    [ry.targetFps, ry.maxInternalWidth, ry.maxInternalHeight, ry.maxDrawCalls, ry.maxTriangles, ry.shadowMapSize],
    [60, 1920, 1080, 1000, 2000000, 2048]);
});
