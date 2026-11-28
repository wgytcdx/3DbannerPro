(function (global) {
  'use strict';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const DEFAULTS = Object.freeze({
    maxTilt: 15,
    perspective: 1000,
    maxShine: 0.28,
    dynamicShadow: true,
    exploded: false,
    autoCruise: true,
    lerp: 0.12,
    hoverScale: 1.03,
    pressScale: 0.99,
    explodeDepthStep: 42,
    layerMultiplier: 1.8
  });

  const PRESETS = Object.freeze({
    interstellar: {
      name: '星际冰雪',
      basePath: 'assets/posters/interstellar',
      ambientDark: 'rgba(56, 189, 248, 0.16)',
      ambientLight: 'rgba(37, 99, 235, 0.10)',
      labels: ['L1 远景 (-2)', 'L2 冰川 (0)', 'L3 宇航员 (+1)', 'L4 片名 (+3)', 'L5 飘雪 (+10)']
    },
    cyberpunk: {
      name: '赛博都市',
      basePath: 'assets/posters/cyberpunk',
      ambientDark: 'rgba(232, 121, 249, 0.18)',
      ambientLight: 'rgba(192, 38, 211, 0.10)',
      labels: ['L1 霓虹天幕 (-2)', 'L2 都市天际 (0)', 'L3 天桥行者 (+1)', 'L4 HUD 标题 (+3)', 'L5 霓虹雨丝 (+10)']
    },
    shanhai: {
      name: '山海插画',
      basePath: 'assets/posters/shanhai',
      ambientDark: 'rgba(52, 211, 153, 0.16)',
      ambientLight: 'rgba(13, 148, 136, 0.10)',
      labels: ['L1 晨曦远山 (-2)', 'L2 墨山镜湖 (0)', 'L3 青松孤舟 (+1)', 'L4 印章题字 (+3)', 'L5 云岚飞鸟 (+10)']
    }
  });

  /**
   * Zero-dependency 3D Parallax Poster Engine.
   * Supports multi-instance initialization, rAF + LERP interpolation,
   * Pointer Events (desktop + mobile touch), keyboard navigation,
   * gyroscope tilt, 3D explode view, and prefers-reduced-motion.
   */
  class ParallaxPoster {
    constructor(element, options = {}) {
      const targetEl = typeof element === 'string'
        ? document.querySelector(element)
        : element;

      if (!targetEl) {
        throw new Error('ParallaxPoster requires a valid DOM element or selector.');
      }

      const dataOffset = Number(targetEl.dataset.offset);
      const resolvedTilt = Number.isFinite(dataOffset) && dataOffset > 0
        ? dataOffset
        : DEFAULTS.maxTilt;

      this.el = targetEl;
      this.stageEl = targetEl.closest('.stage-viewport') || targetEl.parentElement || targetEl;
      this.shineEl = targetEl.querySelector('.poster__shine, .shine');
      this.layers = Array.from(targetEl.querySelectorAll('.poster__layer, div[class*="layer-"]'))
        .map((layerEl, index) => ({
          el: layerEl,
          offset: Number(layerEl.dataset.offset) || 0,
          index
        }));

      this.options = Object.assign({}, DEFAULTS, { maxTilt: resolvedTilt }, options);
      this.onInteract = typeof options.onInteract === 'function' ? options.onInteract : null;
      this.onCruiseChange = typeof options.onCruiseChange === 'function' ? options.onCruiseChange : null;

      this.current = { nx: 0, ny: 0, scale: 1, explode: this.options.exploded ? 1 : 0 };
      this.target = { nx: 0, ny: 0, scale: 1, explode: this.options.exploded ? 1 : 0 };

      this.rafId = null;
      this.cruiseStartTime = 0;
      this.cruiseActive = false;
      this.isHovering = false;
      this.isDragging = false;
      this.activePointerId = null;
      this.gyroActive = false;

      this.reducedMotionQuery = typeof global.matchMedia === 'function'
        ? global.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
      this.reducedMotion = Boolean(this.reducedMotionQuery && this.reducedMotionQuery.matches);

      this._bindHandlers();
      this._applyStaticConfig();
      this._attachEvents();

      if (this.options.autoCruise && !this.reducedMotion) {
        this.setAutoCruise(true);
      } else {
        this._renderFrame();
      }
    }

    static initAll(selector = '.poster', options = {}) {
      return Array.from(document.querySelectorAll(selector)).map(
        (node) => new ParallaxPoster(node, options)
      );
    }

    _bindHandlers() {
      this._onPointerEnter = this._handlePointerEnter.bind(this);
      this._onPointerMove = this._handlePointerMove.bind(this);
      this._onPointerLeave = this._handlePointerLeave.bind(this);
      this._onPointerDown = this._handlePointerDown.bind(this);
      this._onPointerUp = this._handlePointerUp.bind(this);
      this._onKeyDown = this._handleKeyDown.bind(this);
      this._onOrientation = this._handleOrientation.bind(this);
      this._onReducedMotionChange = this._handleReducedMotionChange.bind(this);
      this._tick = this._loop.bind(this);
    }

    _attachEvents() {
      this.stageEl.addEventListener('pointerenter', this._onPointerEnter);
      this.stageEl.addEventListener('pointermove', this._onPointerMove);
      this.stageEl.addEventListener('pointerleave', this._onPointerLeave);

      this.el.addEventListener('pointerdown', this._onPointerDown);
      this.el.addEventListener('pointerup', this._onPointerUp);
      this.el.addEventListener('pointercancel', this._onPointerUp);
      this.el.addEventListener('keydown', this._onKeyDown);

      if (this.reducedMotionQuery) {
        if (typeof this.reducedMotionQuery.addEventListener === 'function') {
          this.reducedMotionQuery.addEventListener('change', this._onReducedMotionChange);
        } else if (typeof this.reducedMotionQuery.addListener === 'function') {
          this.reducedMotionQuery.addListener(this._onReducedMotionChange);
        }
      }
    }

    _applyStaticConfig() {
      this.el.dataset.offset = String(this.options.maxTilt);
      if (this.stageEl) {
        this.stageEl.style.setProperty('--poster-perspective', `${this.options.perspective}px`);
      }
      this.el.classList.toggle('is-shadow-static', !this.options.dynamicShadow);
      this.el.classList.toggle('is-exploded', Boolean(this.options.exploded));
    }

    setOptions(patch = {}) {
      Object.assign(this.options, patch);
      this.target.explode = this.options.exploded ? 1 : 0;
      this._applyStaticConfig();

      if (this.reducedMotion) {
        this.current.explode = this.target.explode;
        this._renderFrame();
        return;
      }
      this._ensureLoop();
    }

    setAutoCruise(enabled) {
      const next = Boolean(enabled) && !this.reducedMotion;
      if (this.cruiseActive === next) {
        if (this.onCruiseChange) this.onCruiseChange(this.cruiseActive);
        return;
      }
      this.cruiseActive = next;
      if (next) {
        this.cruiseStartTime = performance.now();
        this._ensureLoop();
      } else if (!this.isHovering && !this.isDragging && !this.gyroActive) {
        this.target.nx = 0;
        this.target.ny = 0;
        this.target.scale = 1;
        this._ensureLoop();
      }
      if (this.onCruiseChange) {
        this.onCruiseChange(this.cruiseActive);
      }
    }

    reset() {
      this.target.nx = 0;
      this.target.ny = 0;
      this.target.scale = 1;
      if (this.reducedMotion) {
        this.current.nx = 0;
        this.current.ny = 0;
        this.current.scale = 1;
        this._renderFrame();
        return;
      }
      this._ensureLoop();
    }

    async enableGyroscope() {
      if (typeof global.DeviceOrientationEvent === 'undefined') {
        return false;
      }
      if (typeof global.DeviceOrientationEvent.requestPermission === 'function') {
        try {
          const result = await global.DeviceOrientationEvent.requestPermission();
          if (result !== 'granted') return false;
        } catch (_err) {
          return false;
        }
      }
      this.gyroActive = true;
      this.setAutoCruise(false);
      global.addEventListener('deviceorientation', this._onOrientation);
      this._ensureLoop();
      return true;
    }

    disableGyroscope() {
      this.gyroActive = false;
      global.removeEventListener('deviceorientation', this._onOrientation);
      this.reset();
    }

    destroy() {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.disableGyroscope();
      this.stageEl.removeEventListener('pointerenter', this._onPointerEnter);
      this.stageEl.removeEventListener('pointermove', this._onPointerMove);
      this.stageEl.removeEventListener('pointerleave', this._onPointerLeave);
      this.el.removeEventListener('pointerdown', this._onPointerDown);
      this.el.removeEventListener('pointerup', this._onPointerUp);
      this.el.removeEventListener('pointercancel', this._onPointerUp);
      this.el.removeEventListener('keydown', this._onKeyDown);

      if (this.reducedMotionQuery) {
        if (typeof this.reducedMotionQuery.removeEventListener === 'function') {
          this.reducedMotionQuery.removeEventListener('change', this._onReducedMotionChange);
        } else if (typeof this.reducedMotionQuery.removeListener === 'function') {
          this.reducedMotionQuery.removeListener(this._onReducedMotionChange);
        }
      }
    }

    _notifyUserInteract() {
      if (this.cruiseActive) {
        this.setAutoCruise(false);
      }
      if (this.onInteract) {
        this.onInteract();
      }
    }

    _computeNormalizedCoords(clientX, clientY) {
      const rect = this.el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const width = this.el.offsetWidth || rect.width || 1;
      const height = this.el.offsetHeight || rect.height || 1;

      return {
        nx: clamp((clientX - centerX) / width, -0.5, 0.5),
        ny: clamp((clientY - centerY) / height, -0.5, 0.5)
      };
    }

    _handlePointerEnter(event) {
      if (this.reducedMotion || event.pointerType === 'touch') return;
      this.isHovering = true;
      this._notifyUserInteract();
      this.target.scale = this.options.hoverScale;
      this._updateFromPointer(event);
    }

    _handlePointerMove(event) {
      if (this.reducedMotion) return;
      if (event.pointerType === 'touch' && !this.isDragging) return;
      if (!this.isHovering && event.pointerType !== 'touch') {
        this.isHovering = true;
        this.target.scale = this.options.hoverScale;
      }
      this._notifyUserInteract();
      this._updateFromPointer(event);
    }

    _handlePointerLeave(event) {
      if (event.pointerType === 'touch') return;
      this.isHovering = false;
      this.isDragging = false;
      if (!this.gyroActive) {
        this.reset();
      }
    }

    _handlePointerDown(event) {
      if (this.reducedMotion) return;
      this.isDragging = true;
      this.activePointerId = event.pointerId;
      this._notifyUserInteract();
      if (typeof this.el.setPointerCapture === 'function') {
        try {
          this.el.setPointerCapture(event.pointerId);
        } catch (_err) {
          // Ignore synthetic pointer events without active pointerId
        }
      }
      this.target.scale = this.options.pressScale;
      this._updateFromPointer(event);
    }

    _handlePointerUp(event) {
      if (this.activePointerId !== null && typeof this.el.releasePointerCapture === 'function') {
        try {
          this.el.releasePointerCapture(this.activePointerId);
        } catch (_err) {
          // Ignore if already released
        }
      }
      this.isDragging = false;
      this.activePointerId = null;

      if (event.pointerType === 'touch') {
        if (!this.gyroActive) this.reset();
      } else if (this.isHovering) {
        this.target.scale = this.options.hoverScale;
        this._ensureLoop();
      } else if (!this.gyroActive) {
        this.reset();
      }
    }

    _handleKeyDown(event) {
      if (this.reducedMotion) return;
      const step = 0.12;
      let handled = true;

      switch (event.key) {
        case 'ArrowLeft':
          this.target.nx = clamp(this.target.nx - step, -0.5, 0.5);
          break;
        case 'ArrowRight':
          this.target.nx = clamp(this.target.nx + step, -0.5, 0.5);
          break;
        case 'ArrowUp':
          this.target.ny = clamp(this.target.ny - step, -0.5, 0.5);
          break;
        case 'ArrowDown':
          this.target.ny = clamp(this.target.ny + step, -0.5, 0.5);
          break;
        case 'Escape':
        case '0':
          this.target.nx = 0;
          this.target.ny = 0;
          this.target.scale = 1;
          break;
        default:
          handled = false;
      }

      if (handled) {
        event.preventDefault();
        this._notifyUserInteract();
        if (event.key !== 'Escape' && event.key !== '0') {
          this.target.scale = this.options.hoverScale;
        }
        this._ensureLoop();
      }
    }

    _handleOrientation(event) {
      if (!this.gyroActive || this.reducedMotion) return;
      if (event.gamma === null || event.beta === null) return;
      const nx = clamp(event.gamma / 60, -0.5, 0.5);
      const ny = clamp((event.beta - 45) / 60, -0.5, 0.5);
      this.target.nx = nx;
      this.target.ny = ny;
      this._ensureLoop();
    }

    _handleReducedMotionChange(event) {
      this.reducedMotion = Boolean(event.matches);
      if (this.reducedMotion) {
        this.setAutoCruise(false);
        this.current.nx = 0;
        this.current.ny = 0;
        this.current.scale = 1;
        this.current.explode = this.options.exploded ? 1 : 0;
        this.target.nx = 0;
        this.target.ny = 0;
        this.target.scale = 1;
        this.target.explode = this.current.explode;
        if (this.rafId !== null) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
        this._renderFrame();
      }
    }

    _updateFromPointer(event) {
      const coords = this._computeNormalizedCoords(event.clientX, event.clientY);
      this.target.nx = coords.nx;
      this.target.ny = coords.ny;
      this._ensureLoop();
    }

    _ensureLoop() {
      if (this.rafId === null) {
        this.rafId = requestAnimationFrame(this._tick);
      }
    }

    _loop(now) {
      this.rafId = null;

      if (this.cruiseActive && !this.reducedMotion) {
        const elapsed = (now - this.cruiseStartTime) * 0.001;
        this.target.nx = Math.sin(elapsed * 0.85) * 0.22;
        this.target.ny = Math.sin(elapsed * 1.7) * 0.14;
        this.target.scale = 1.015;
      }

      const k = this.options.lerp;
      this.current.nx += (this.target.nx - this.current.nx) * k;
      this.current.ny += (this.target.ny - this.current.ny) * k;
      this.current.scale += (this.target.scale - this.current.scale) * k;
      this.current.explode += (this.target.explode - this.current.explode) * k;

      this._renderFrame();

      const settled =
        Math.abs(this.target.nx - this.current.nx) < 0.0008 &&
        Math.abs(this.target.ny - this.current.ny) < 0.0008 &&
        Math.abs(this.target.scale - this.current.scale) < 0.0008 &&
        Math.abs(this.target.explode - this.current.explode) < 0.0008;

      if (this.cruiseActive || !settled) {
        this.rafId = requestAnimationFrame(this._tick);
      } else {
        this.current.nx = this.target.nx;
        this.current.ny = this.target.ny;
        this.current.scale = this.target.scale;
        this.current.explode = this.target.explode;
        this._renderFrame();
      }
    }

    _renderFrame() {
      const { nx, ny, scale, explode } = this.current;
      const maxTilt = this.options.maxTilt;

      if (this.reducedMotion && explode === 0) {
        this.el.style.transform = '';
        this.el.style.setProperty('--sx', '0px');
        this.el.style.setProperty('--sy', '28px');
        this.el.style.setProperty('--shine-opacity', '0');
        for (let i = 0; i < this.layers.length; i++) {
          this.layers[i].el.style.transform = '';
        }
        return;
      }

      const baseRotX = -ny * maxTilt;
      const baseRotY = nx * maxTilt * 1.4;
      const rotX = baseRotX * (1 - 0.35 * explode) + 20 * explode;
      const rotY = baseRotY * (1 - 0.35 * explode) - 38 * explode;
      const moveX = -nx * maxTilt * 0.6 * (1 - 0.5 * explode);
      const moveY = -ny * maxTilt * 0.6 * (1 - 0.5 * explode);
      const finalScale = scale * (1 - 0.14 * explode);

      this.el.style.transform =
        `translate3d(${moveX.toFixed(2)}px, ${moveY.toFixed(2)}px, 0) ` +
        `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) ` +
        `scale(${finalScale.toFixed(4)})`;

      // Dynamic two-layer physical shadow offset
      if (this.options.dynamicShadow) {
        this.el.style.setProperty('--sx', `${(-nx * 36).toFixed(1)}px`);
        this.el.style.setProperty('--sy', `${(28 - ny * 24).toFixed(1)}px`);
      }

      // Specular radial highlight strictly capped by maxShine
      const mx = (nx + 0.5) * 100;
      const my = (ny + 0.5) * 100;
      const dist = Math.hypot(nx, ny);
      const shineOpacity = clamp((dist / 0.707) * this.options.maxShine, 0, this.options.maxShine);
      this.el.style.setProperty('--mx', `${mx.toFixed(1)}%`);
      this.el.style.setProperty('--my', `${my.toFixed(1)}%`);
      this.el.style.setProperty('--shine-opacity', shineOpacity.toFixed(3));

      // Per-layer parallax translation + centered Z separation for Explode View
      const depthRatio = maxTilt / 15;
      const factor = this.options.layerMultiplier * depthRatio * (1 - 0.45 * explode);
      const zStep = this.options.explodeDepthStep * explode;
      const midIndex = (this.layers.length - 1) / 2;

      for (let i = 0; i < this.layers.length; i++) {
        const layer = this.layers[i];
        const lx = -nx * layer.offset * factor;
        const ly = -ny * layer.offset * factor;
        const lz = (layer.index - midIndex) * zStep;
        layer.el.style.transform =
          `translate3d(${lx.toFixed(2)}px, ${ly.toFixed(2)}px, ${lz.toFixed(2)}px)`;
      }
    }
  }

  function updateRangeProgress(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const val = Number(input.value) || 0;
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty('--pct', `${pct.toFixed(1)}%`);
  }

  function initShowcase() {
    const posterEl = document.getElementById('demo-poster');
    if (!posterEl) {
      // Standalone embed mode: auto-initialize any .poster elements
      ParallaxPoster.initAll('.poster');
      return;
    }

    const hintEl = document.getElementById('stage-hint');
    const cruiseBtn = document.getElementById('btn-cruise');
    const themeBtn = document.getElementById('btn-theme');
    const themeLabel = document.getElementById('theme-label');
    const gyroBtn = document.getElementById('btn-gyro');
    const drawerBtn = document.getElementById('btn-drawer');
    const inspectorPanel = document.getElementById('inspector-panel');

    const ctrlTilt = document.getElementById('ctrl-tilt');
    const ctrlPerspective = document.getElementById('ctrl-perspective');
    const ctrlShine = document.getElementById('ctrl-shine');
    const ctrlShadow = document.getElementById('ctrl-shadow');
    const ctrlExplode = document.getElementById('ctrl-explode');

    const valTilt = document.getElementById('val-tilt');
    const valPerspective = document.getElementById('val-perspective');
    const valShine = document.getElementById('val-shine');
    const configPreview = document.getElementById('config-preview');
    const resetBtn = document.getElementById('btn-reset');
    const copyBtn = document.getElementById('btn-copy');
    const presetButtons = Array.from(document.querySelectorAll('.preset-card'));

    let currentPresetKey = 'interstellar';

    function syncCruiseButton(active) {
      if (!cruiseBtn) return;
      cruiseBtn.classList.toggle('is-active', active);
      cruiseBtn.setAttribute('aria-pressed', String(active));
    }

    const poster = new ParallaxPoster(posterEl, {
      maxTilt: Number(ctrlTilt ? ctrlTilt.value : DEFAULTS.maxTilt),
      perspective: Number(ctrlPerspective ? ctrlPerspective.value : DEFAULTS.perspective),
      maxShine: Number(ctrlShine ? ctrlShine.value : DEFAULTS.maxShine),
      dynamicShadow: ctrlShadow ? ctrlShadow.checked : DEFAULTS.dynamicShadow,
      exploded: ctrlExplode ? ctrlExplode.checked : DEFAULTS.exploded,
      autoCruise: true,
      onInteract: () => {
        if (hintEl) hintEl.classList.add('is-dismissed');
      },
      onCruiseChange: syncCruiseButton
    });

    function applyAmbientForPreset() {
      const preset = PRESETS[currentPresetKey] || PRESETS.interstellar;
      const isLight = document.documentElement.dataset.theme === 'light';
      document.documentElement.style.setProperty(
        '--bg-ambient',
        isLight ? preset.ambientLight : preset.ambientDark
      );
    }

    function applyTheme(theme) {
      const resolved = theme === 'light' ? 'light' : 'dark';
      document.documentElement.dataset.theme = resolved;
      if (themeBtn) themeBtn.setAttribute('aria-pressed', String(resolved === 'light'));
      if (themeLabel) themeLabel.textContent = resolved === 'light' ? '影院深色' : '浅色展厅';
      applyAmbientForPreset();
      try {
        global.localStorage.setItem('3dbannerpro-theme', resolved);
      } catch (_err) {
        // Ignore storage restrictions in private mode or sandboxed iframes
      }
    }

    try {
      const savedTheme = global.localStorage.getItem('3dbannerpro-theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        applyTheme(savedTheme);
      } else {
        applyTheme('dark');
      }
    } catch (_err) {
      applyTheme('dark');
    }

    function updateConfigSnippet() {
      if (!configPreview) return;
      const { maxTilt, perspective, maxShine, dynamicShadow, exploded } = poster.options;
      configPreview.textContent =
`<div class="poster" data-offset="${maxTilt}">
  <div class="shine"></div>
  <div class="layer-1" data-offset="-2"></div>
  <div class="layer-2" data-offset="0"></div>
  <div class="layer-3" data-offset="1"></div>
  <div class="layer-4" data-offset="3"></div>
  <div class="layer-5" data-offset="10"></div>
</div>
<script>
new ParallaxPoster('.poster', {
  maxTilt: ${maxTilt}, perspective: ${perspective},
  maxShine: ${maxShine.toFixed(2)}, dynamicShadow: ${dynamicShadow},
  exploded: ${exploded} // preset: "${currentPresetKey}"
});
</script>`;
    }

    function applyPreset(key) {
      const preset = PRESETS[key];
      if (!preset) return;
      currentPresetKey = key;

      poster.layers.forEach((layer, idx) => {
        layer.el.style.backgroundImage = `url("${preset.basePath}/layer-${idx + 1}.svg")`;
        if (preset.labels[idx]) {
          layer.el.dataset.layerLabel = preset.labels[idx];
        }
      });

      presetButtons.forEach((btn) => {
        const active = btn.dataset.preset === key;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-checked', String(active));
      });

      applyAmbientForPreset();
      updateConfigSnippet();
    }

    function syncControlsUI() {
      if (ctrlTilt) {
        valTilt.textContent = `${ctrlTilt.value}°`;
        updateRangeProgress(ctrlTilt);
      }
      if (ctrlPerspective) {
        valPerspective.textContent = `${ctrlPerspective.value}px`;
        updateRangeProgress(ctrlPerspective);
      }
      if (ctrlShine) {
        valShine.textContent = Number(ctrlShine.value).toFixed(2);
        updateRangeProgress(ctrlShine);
      }
      updateConfigSnippet();
    }

    // Bind Topbar controls
    if (cruiseBtn) {
      cruiseBtn.addEventListener('click', () => {
        poster.setAutoCruise(!poster.cruiseActive);
      });
    }

    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const nextTheme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
        applyTheme(nextTheme);
      });
    }

    // Bind Preset cards
    presetButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyPreset(btn.dataset.preset);
      });
    });

    // Bind Inspector sliders & switches
    if (ctrlTilt) {
      ctrlTilt.addEventListener('input', () => {
        poster.setOptions({ maxTilt: Number(ctrlTilt.value) });
        syncControlsUI();
      });
    }

    if (ctrlPerspective) {
      ctrlPerspective.addEventListener('input', () => {
        poster.setOptions({ perspective: Number(ctrlPerspective.value) });
        syncControlsUI();
      });
    }

    if (ctrlShine) {
      ctrlShine.addEventListener('input', () => {
        poster.setOptions({ maxShine: Number(ctrlShine.value) });
        syncControlsUI();
      });
    }

    if (ctrlShadow) {
      ctrlShadow.addEventListener('change', () => {
        poster.setOptions({ dynamicShadow: ctrlShadow.checked });
        updateConfigSnippet();
      });
    }

    if (ctrlExplode) {
      ctrlExplode.addEventListener('change', () => {
        poster.setOptions({ exploded: ctrlExplode.checked });
        updateConfigSnippet();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (ctrlTilt) ctrlTilt.value = String(DEFAULTS.maxTilt);
        if (ctrlPerspective) ctrlPerspective.value = String(DEFAULTS.perspective);
        if (ctrlShine) ctrlShine.value = String(DEFAULTS.maxShine);
        if (ctrlShadow) ctrlShadow.checked = DEFAULTS.dynamicShadow;
        if (ctrlExplode) ctrlExplode.checked = DEFAULTS.exploded;

        poster.setOptions({
          maxTilt: DEFAULTS.maxTilt,
          perspective: DEFAULTS.perspective,
          maxShine: DEFAULTS.maxShine,
          dynamicShadow: DEFAULTS.dynamicShadow,
          exploded: DEFAULTS.exploded
        });
        poster.reset();
        syncControlsUI();
      });
    }

    if (copyBtn) {
      let copyTimer = null;
      copyBtn.addEventListener('click', async () => {
        const text = configPreview ? configPreview.textContent : '';
        let copied = false;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          try {
            await navigator.clipboard.writeText(text);
            copied = true;
          } catch (_err) {
            copied = false;
          }
        }
        if (!copied) {
          const area = document.createElement('textarea');
          area.value = text;
          area.style.position = 'fixed';
          area.style.opacity = '0';
          document.body.appendChild(area);
          area.select();
          try {
            copied = document.execCommand('copy');
          } catch (_err) {
            copied = false;
          }
          document.body.removeChild(area);
        }

        copyBtn.textContent = copied ? '已复制 ✓' : '复制失败';
        if (copyTimer) clearTimeout(copyTimer);
        copyTimer = setTimeout(() => {
          copyBtn.textContent = '复制配置';
        }, 1600);
      });
    }

    // Mobile Inspector Drawer toggle
    if (drawerBtn && inspectorPanel) {
      drawerBtn.addEventListener('click', () => {
        const nextOpen = !inspectorPanel.classList.contains('is-open');
        inspectorPanel.classList.toggle('is-open', nextOpen);
        drawerBtn.setAttribute('aria-expanded', String(nextOpen));
      });
    }

    // Mobile Gyroscope button (shown on coarse-pointer / touch devices with sensor API)
    const supportsGyro =
      typeof global.DeviceOrientationEvent !== 'undefined' &&
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(pointer: coarse)').matches;

    if (gyroBtn && supportsGyro) {
      gyroBtn.hidden = false;
      gyroBtn.addEventListener('click', async () => {
        if (poster.gyroActive) {
          poster.disableGyroscope();
          gyroBtn.classList.remove('is-active');
          gyroBtn.setAttribute('aria-pressed', 'false');
        } else {
          const ok = await poster.enableGyroscope();
          gyroBtn.classList.toggle('is-active', ok);
          gyroBtn.setAttribute('aria-pressed', String(ok));
        }
      });
    }

    applyPreset('interstellar');
    syncControlsUI();
  }

  global.ParallaxPoster = ParallaxPoster;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initShowcase);
  } else {
    initShowcase();
  }
})(window);
