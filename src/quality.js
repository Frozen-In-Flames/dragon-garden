// Hardware quality baselines: the game renders at the RK3588 ARM64
// floor by default and scales up to the Ryzen mini-PC class only when
// the device proves it can. Budgets are engineering targets, not
// measurements: no RK3588 or Ryzen mini-PC hardware was available when
// these were set, so on-device performance is UNVERIFIED until a bench
// run on the real boards (see QUALITY.md, ?bench=1).

export const TIERS = {
    'rk3588': {
      id: 'rk3588', label: 'RK3588 ARM64 (Mali-G610) baseline',
      targetFps: 60, frameBudgetMs: 1000 / 60,
      maxInternalWidth: 1280, maxInternalHeight: 720, maxDpr: 1,
      scale: { min: 0.5, start: 0.85, max: 1.0 },
      maxDrawCalls: 300, maxTriangles: 350000, maxParticles: 2000,
      shadowMapSize: 512, anisotropy: 2, aoSamples: 2,
      starCount: 40, burstParticles: 36, petalCap: 6, latticeStep: 4,
    },
    'ryzen-mini': {
      id: 'ryzen-mini', label: 'Ryzen mini-PC class (Radeon 860M)',
      targetFps: 60, frameBudgetMs: 1000 / 60,
      maxInternalWidth: 1920, maxInternalHeight: 1080, maxDpr: 1.5,
      scale: { min: 0.6, start: 1.0, max: 1.25 },
      maxDrawCalls: 1000, maxTriangles: 2000000, maxParticles: 12000,
      shadowMapSize: 2048, anisotropy: 8, aoSamples: 16,
      starCount: 120, burstParticles: 90, petalCap: 99, latticeStep: 3,
    },
  };
export const TIER_IDS = Object.keys(TIERS);

  // signals: { override, gpuRenderer, platform, cores }
  // Unknown hardware gets the RK3588 floor: the baseline is the
  // guarantee, headroom must be proven, never assumed.
export function detectTier(signals = {}) {
    const gpu = String(signals.gpuRenderer || '').toLowerCase();
    const platform = String(signals.platform || '').toLowerCase();
    if (TIERS[signals.override]) return { tier: TIERS[signals.override], reason: 'manual override' };
    if (/mali|rk3588|adreno|powervr|immortalis/.test(gpu))
      return { tier: TIERS['rk3588'], reason: 'mobile/ARM GPU: ' + signals.gpuRenderer };
    if (/radeon|ryzen|geforce|apple m|intel.*arc|rtx|gtx/.test(gpu))
      return { tier: TIERS['ryzen-mini'], reason: 'desktop-class GPU: ' + signals.gpuRenderer };
    if (/arm|aarch64|android|iphone|ipad/.test(platform))
      return { tier: TIERS['rk3588'], reason: 'ARM platform: ' + signals.platform };
    if ((signals.cores || 0) >= 8 && /win|mac|linux|x86/.test(platform))
      return { tier: TIERS['ryzen-mini'], reason: 'x86 desktop, ' + signals.cores + ' cores' };
    return { tier: TIERS['rk3588'], reason: 'unknown hardware: RK3588 floor by default' };
  }

  // Internal render size for a CSS box: fit CSS*dpr into the tier cap
  // (downscale only), then apply the dynamic scale. Aspect preserved.
export function fitResolution(cssW, cssH, tier, scale, dpr = 1) {
    const s = Math.max(tier.scale.min, Math.min(tier.scale.max, scale));
    const wantW = Math.max(1, cssW) * Math.min(dpr || 1, tier.maxDpr);
    const wantH = Math.max(1, cssH) * Math.min(dpr || 1, tier.maxDpr);
    const cap = Math.min(1, tier.maxInternalWidth / wantW, tier.maxInternalHeight / wantH);
    const width = Math.max(160, Math.round(wantW * cap * s));
    const height = Math.max(90, Math.round(wantH * cap * s));
    return { width, height, scale: s, pixelRatio: width / Math.max(1, cssW) };
  }

  // Dynamic resolution governor: EMA frame time, hysteresis band,
  // cooldown. Deterministic in the frame-time sequence (unit-testable).
export class ScaleGovernor {
    constructor(tier) {
      this.tier = tier;
      this.scale = tier.scale.start;
      this.emaMs = tier.frameBudgetMs;
      this.frames = 0; this.cooldown = 0;
    }
    update(frameMs) {
      if (!Number.isFinite(frameMs) || frameMs < 0) throw new RangeError('frameMs must be finite >= 0');
      const budget = this.tier.frameBudgetMs;
      const sample = Math.min(frameMs, 2 * budget); // one spike cannot move it
      this.emaMs += 0.05 * (sample - this.emaMs);
      this.frames++;
      if (this.cooldown > 0) this.cooldown--;
      let changed = false;
      if (this.frames > 30 && this.cooldown === 0) {
        if (this.emaMs > budget * 1.08 && this.scale > this.tier.scale.min) {
          this.scale = Math.max(this.tier.scale.min, +(this.scale - 0.1).toFixed(2)); changed = true;
        } else if (this.emaMs < budget * 0.72 && this.scale < this.tier.scale.max) {
          this.scale = Math.min(this.tier.scale.max, +(this.scale + 0.05).toFixed(2)); changed = true;
        }
        if (changed) this.cooldown = 45;
      }
      return { scale: this.scale, changed, emaMs: this.emaMs, fps: 1000 / Math.max(this.emaMs, 0.01) };
    }
  }

export function evaluateBudget(tier, sample = {}) {
    const violations = [];
    const check = (name, value, max) => {
      if (value != null && value > max) violations.push(name + ' ' + value + ' > budget ' + max);
    };
    check('drawCalls', sample.drawCalls, tier.maxDrawCalls);
    check('triangles', sample.triangles, tier.maxTriangles);
    check('particles', sample.particles, tier.maxParticles);
    if (sample.fps != null && sample.fps < tier.targetFps * 0.9)
      violations.push('fps ' + Math.round(sample.fps) + ' < 90% of target ' + tier.targetFps);
    return { ok: violations.length === 0, violations };
  }

  // Browser signal probe (no-op safe outside a browser).
export function probeSignals(override) {
    const signals = { override, cores: 0, platform: '', gpuRenderer: '' };
    if (typeof navigator !== 'undefined') {
      signals.cores = navigator.hardwareConcurrency || 0;
      signals.platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || '';
    }
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) signals.gpuRenderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    } catch { /* renderer string is best-effort */ }
    return signals;
  }

