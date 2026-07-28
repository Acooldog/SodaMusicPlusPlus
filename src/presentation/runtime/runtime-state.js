  function debugLog(event, detail = {}) {
    const record = { at: new Date().toISOString(), event, detail };
    try {
      const previous = JSON.parse(localStorage.getItem('soda-plugin-debug-log-v1') || '[]');
      const entries = Array.isArray(previous) ? previous.slice(-79) : [];
      entries.push(record);
      localStorage.setItem('soda-plugin-debug-log-v1', JSON.stringify(entries));
    } catch (_) {}
    try { console.info('[SodaPlugin]', event, detail); } catch (_) {}
  }

  function debugLogThrottled(event, detail = {}, interval = 1000, key = event) {
    try {
      const now = Date.now();
      const state = window.__sodaPluginLogThrottle || {};
      if (state[key] && now - state[key] < interval) return;
      state[key] = now;
      window.__sodaPluginLogThrottle = state;
    } catch (_) {}
    debugLog(event, detail);
  }

  function loadState() {
    return settingsStore.read();
  }

  function loadDownloads() {
    return downloadRepository.list();
  }

  function saveDownloads() {
    downloadRepository.replace(downloads);
  }

  function makeJobId() {
    return `qishui-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function saveState() {
    settingsStore.write(state);
  }

  function delay(milliseconds) {
    return new Promise(resolve => window.setTimeout(resolve, milliseconds));
  }

  function loadVisualMode() {
    try {
      const stored = localStorage.getItem(visualModeStorageKey);
      return stored === visualModeKey ? visualModeKey : visualNativeModeKey;
    } catch (_) {
      return visualNativeModeKey;
    }
  }

  function saveVisualMode() {
    try {
      if (visualMode) localStorage.setItem(visualModeStorageKey, visualMode);
      else localStorage.removeItem(visualModeStorageKey);
    } catch (_) {}
  }

  function loadVisualSettings() {
    const defaults = {
      coverX: 0,
      coverY: 0,
      coverOffsetX: 0,
      coverOffsetY: 0,
      coverWidth: 0,
      coverHeight: 0,
      lyricsX: 0,
      lyricsY: 0,
      lyricsWidth: 0,
      lyricsHeight: 0,
      lyricFont: 'MiSans, -apple-system, BlinkMacSystemFont, sans-serif',
      lyricColor: '#ffffff',
      lyricSize: 30,
      particleCount: 2048,
      rhythmEffect: 'ripple',
      lyricTheme: 'particle',
      coverTheme: 'particle',
      backgroundPath: visualWallpaperDefaultPath,
      backgroundBlur: 12,
      disableNativeLyricsBackdrop: false,
      themeLinkVersion: 1,
    };
    try {
      const stored = JSON.parse(localStorage.getItem(visualSettingsStorageKey) || '{}');
      return {
        coverX: Number.isFinite(Number(stored.coverX)) ? Math.max(-50, Math.min(50, Number(stored.coverX))) : defaults.coverX,
        coverY: Number.isFinite(Number(stored.coverY)) ? Math.max(-50, Math.min(50, Number(stored.coverY))) : defaults.coverY,
        coverOffsetX: Number.isFinite(Number(stored.coverOffsetX)) ? Math.max(-1200, Math.min(1200, Number(stored.coverOffsetX))) : defaults.coverOffsetX,
        coverOffsetY: Number.isFinite(Number(stored.coverOffsetY)) ? Math.max(-900, Math.min(900, Number(stored.coverOffsetY))) : defaults.coverOffsetY,
        coverWidth: Number.isFinite(Number(stored.coverWidth)) ? Math.max(160, Math.min(1800, Number(stored.coverWidth))) : defaults.coverWidth,
        coverHeight: Number.isFinite(Number(stored.coverHeight)) ? Math.max(160, Math.min(1800, Number(stored.coverHeight))) : defaults.coverHeight,
        lyricsX: Number.isFinite(Number(stored.lyricsX)) ? Math.max(-480, Math.min(480, Number(stored.lyricsX))) : defaults.lyricsX,
        lyricsY: Number.isFinite(Number(stored.lyricsY)) ? Math.max(-360, Math.min(360, Number(stored.lyricsY))) : defaults.lyricsY,
        lyricsWidth: Number.isFinite(Number(stored.lyricsWidth)) ? Math.max(240, Math.min(1800, Number(stored.lyricsWidth))) : defaults.lyricsWidth,
        lyricsHeight: Number.isFinite(Number(stored.lyricsHeight)) ? Math.max(120, Math.min(1200, Number(stored.lyricsHeight))) : defaults.lyricsHeight,
        lyricFont: typeof stored.lyricFont === 'string' && stored.lyricFont ? stored.lyricFont : defaults.lyricFont,
        lyricColor: /^#[0-9a-f]{6}$/i.test(stored.lyricColor || '') ? stored.lyricColor : defaults.lyricColor,
        lyricSize: Number.isFinite(Number(stored.lyricSize)) ? Math.max(16, Math.min(96, Number(stored.lyricSize))) : defaults.lyricSize,
        particleCount: Number.isFinite(Number(stored.particleCount))
          ? Math.max(256, Math.min(4096, Math.round(Number(stored.particleCount) / 128) * 128))
          : defaults.particleCount,
        rhythmEffect: visualRhythmEffects.some(effect => effect.key === stored.rhythmEffect)
          ? stored.rhythmEffect
          : defaults.rhythmEffect,
        lyricTheme: stored.themeLinkVersion === 1
          ? (stored.lyricTheme === 'native' || stored.coverTheme === 'native' ? 'native' : 'particle')
          : defaults.lyricTheme,
        coverTheme: stored.themeLinkVersion === 1
          ? (stored.lyricTheme === 'native' || stored.coverTheme === 'native' ? 'native' : 'particle')
          : defaults.coverTheme,
        backgroundPath: typeof stored.backgroundPath === 'string' && stored.backgroundPath.trim()
          ? stored.backgroundPath.trim()
          : defaults.backgroundPath,
        backgroundBlur: Number.isFinite(Number(stored.backgroundBlur))
          ? Math.max(0, Math.min(32, Math.round(Number(stored.backgroundBlur))))
          : defaults.backgroundBlur,
        disableNativeLyricsBackdrop: stored.disableNativeLyricsBackdrop === true,
        themeLinkVersion: stored.themeLinkVersion === 1 ? 1 : defaults.themeLinkVersion,
      };
    } catch (_) {
      return defaults;
    }
  }

  function saveVisualSettings() {
    try { localStorage.setItem(visualSettingsStorageKey, JSON.stringify(visualSettings)); } catch (_) {}
  }

  function defaultAudioSettings() {
    return {
      preset: 'none',
      bands: audioBandFrequencies.map(() => 0),
      low: 0,
      high: 0,
      ambienceDepth: 0,
      ambienceStrength: 0,
      ambience: 'none',
      nativeEffect: 'none',
      customEnabled: false,
    };
  }

  function loadAudioSettings() {
    const defaults = defaultAudioSettings();
    try {
      const stored = JSON.parse(localStorage.getItem(audioSettingsStorageKey) || '{}');
      const bands = Array.isArray(stored.bands) && stored.bands.length === audioBandFrequencies.length
        ? stored.bands.map(value => Math.max(-12, Math.min(12, Number(value) || 0)))
        : defaults.bands;
      return {
        preset: audioPresetOptions.some(option => option.key === stored.preset) ? stored.preset : 'none',
        bands,
        low: Math.max(-12, Math.min(12, Number(stored.low) || 0)),
        high: Math.max(-12, Math.min(12, Number(stored.high) || 0)),
        ambienceDepth: Math.max(0, Math.min(100, Number(stored.ambienceDepth) || 0)),
        ambienceStrength: Math.max(0, Math.min(100, Number(stored.ambienceStrength) || 0)),
        ambience: typeof stored.ambience === 'string' && stored.ambience ? stored.ambience : 'none',
        nativeEffect: nativeAudioEffectOptions.some(([key]) => key === stored.nativeEffect)
          ? stored.nativeEffect : 'none',
        customEnabled: stored.customEnabled === true,
      };
    } catch (_) {
      return defaults;
    }
  }

  const audioSettings = loadAudioSettings();
  const visualPlaybackStorageKey = 'soda-plugin-visual-playback-v1';

  function saveAudioSettings() {
    try { localStorage.setItem(audioSettingsStorageKey, JSON.stringify(audioSettings)); } catch (_) {}
    applyAudioSettingsToGraph();
    debugLogThrottled('custom-audio-settings-saved', {
      customEnabled: audioSettings.customEnabled,
      preset: audioSettings.preset,
      nativeEffect: audioSettings.nativeEffect,
      ambience: audioSettings.ambience,
    }, 500, 'custom-audio-settings-saved');
  }

  function clampAudioValue(value, min, max) {
    return Math.max(min, Math.min(max, Number(value) || 0));
  }
