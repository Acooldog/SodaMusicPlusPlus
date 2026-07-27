  function syncVisualStageShape(coverElement, coverContainer) {
    if (!visualStage || !coverElement) return;
    const imageStyle = window.getComputedStyle(coverElement);
    const containerStyle = coverContainer ? window.getComputedStyle(coverContainer) : undefined;
    const imageRadius = imageStyle.borderRadius;
    const containerRadius = containerStyle?.borderRadius;
    visualStage.style.borderRadius = imageRadius && imageRadius !== '0px'
      ? imageRadius
      : (containerRadius || '0px');
  }

  function buildCoverParticles(image) {
    if (!image || !visualStage) {
      const hadParticles = visualStageParticles.length > 0;
      visualStageParticles = [];
      setVisualCoverSourceHidden(false);
      if (hadParticles || visualParticleBuildSignature !== 'empty') {
        debugLog('visual-cover-particles-empty', {
          hasImage: Boolean(image),
          hasStage: Boolean(visualStage),
        });
        visualParticleBuildSignature = 'empty';
      }
      return;
    }
    const imageWidth = image.naturalWidth || image.width || 1;
    const imageHeight = image.naturalHeight || image.height || 1;
    const presentation = visualPresentationSettings();
    const configuredParticleCount = Math.max(256, Math.min(4096, Number(presentation.particleCount) || 2048));
    const requestedCount = Math.max(256, Math.min(
      8192,
      Math.round(configuredParticleCount * (
        visualParticleDensityFullscreen ? visualFullscreenParticleMultiplier : 1
      )),
    ));
    const rect = visualStage.getBoundingClientRect();
    const displayRatio = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1;
    const sourceRatio = imageWidth / imageHeight;
    let cropX = 0;
    let cropY = 0;
    let cropWidth = imageWidth;
    let cropHeight = imageHeight;
    if (sourceRatio > displayRatio) {
      cropWidth = imageHeight * displayRatio;
      cropX = (imageWidth - cropWidth) * 0.5;
    } else {
      cropHeight = imageWidth / displayRatio;
      cropY = (imageHeight - cropHeight) * 0.5;
    }
    const gridX = Math.max(8, Math.round(Math.sqrt(requestedCount * displayRatio)));
    const gridY = Math.max(8, Math.round(gridX / displayRatio));
    const areaWidth = rect.width;
    const areaHeight = rect.height;
    const originX = (rect.width - areaWidth) * 0.5;
    const originY = (rect.height - areaHeight) * 0.5;
    const offsetX = rect.width * (presentation.coverX / 100);
    const offsetY = rect.height * (presentation.coverY / 100);
    const stepX = areaWidth / gridX;
    const stepY = areaHeight / gridY;
    const pointSize = Math.max(1.4, Math.min(5.5, Math.min(stepX, stepY) * 0.94));
    visualStageParticles = Array.from({ length: gridX * gridY }, (_, index) => {
      const particleX = index % gridX;
      const particleY = Math.floor(index / gridX);
      const normalX = (particleX + 0.5) / gridX;
      const normalY = (particleY + 0.5) / gridY;
      const curveX = normalX * 2 - 1;
      const curveY = normalY * 2 - 1;
      const curveDistance = Math.min(1, curveX * curveX * 0.84 + curveY * curveY * 0.84);
      const depth = Math.sqrt(Math.max(0.1, 1 - curveDistance));
      return {
        baseX: originX + (particleX + 0.5) * stepX + offsetX,
        baseY: originY + (particleY + 0.5) * stepY + offsetY,
        sampleX: cropX + normalX * cropWidth,
        sampleY: cropY + normalY * cropHeight,
        sampleWidth: Math.max(1, cropWidth / gridX),
        sampleHeight: Math.max(1, cropHeight / gridY),
        baseSize: pointSize * (0.88 + (index % 5) * 0.035),
        alpha: 0.72 + (index % 7) * 0.035,
        normalX,
        normalY,
        depth,
        perspective: 0.76 + depth * 0.3,
        random: ((index * 1664525 + 1013904223) >>> 0) / 4294967296,
        phase: index * 0.63,
      };
    });
    const buildSignature = [
      image.src || visualStageImageSource || '',
      visualStageParticles.length,
      Math.round(rect.width),
      Math.round(rect.height),
      visualParticleDensityFullscreen ? 'fullscreen' : 'normal',
    ].join(':');
    if (visualParticleBuildSignature !== buildSignature) {
      debugLog('visual-cover-particles-built', {
        count: visualStageParticles.length,
        stageWidth: rect.width,
        stageHeight: rect.height,
      });
      visualParticleBuildSignature = buildSignature;
    }
    setVisualCoverSourceHidden(true);
  }

  function findPlayingAudio() {
    const audios = [...document.querySelectorAll('audio')];
    return audios.find(audio => !audio.paused && !audio.ended) || audios[0];
  }

  function nativePlayerIndicatesPlaying() {
    const now = performance.now();
    if (now - Number(window.__sodaPluginNativePlayingAt || 0) < 180
      && typeof window.__sodaPluginNativePlaying === 'boolean') {
      return window.__sodaPluginNativePlaying;
    }
    const controls = [...document.querySelectorAll(
      'button, [role="button"], [aria-label], [title]',
    )].filter(node => !node.closest('.soda-plugin'));
    const playing = controls.some(node => {
      const style = window.getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const marker = [node.getAttribute('aria-label'), node.getAttribute('title'), node.textContent]
        .filter(Boolean).join(' ');
      return /暂停|pause/i.test(marker);
    });
    window.__sodaPluginNativePlayingAt = now;
    window.__sodaPluginNativePlaying = playing;
    return playing;
  }

  function readSharedVisualPlayback(now) {
    if (now - Number(window.__sodaPluginSharedPlaybackReadAt || 0) < 180) {
      return window.__sodaPluginSharedPlayback;
    }
    window.__sodaPluginSharedPlaybackReadAt = now;
    try {
      const snapshot = JSON.parse(localStorage.getItem(visualPlaybackStorageKey) || 'null');
      if (!snapshot || !Number.isFinite(Number(snapshot.updatedAt))) {
        window.__sodaPluginSharedPlayback = undefined;
        return undefined;
      }
      if (now - Number(snapshot.updatedAt) > 3500) {
        window.__sodaPluginSharedPlayback = undefined;
        return undefined;
      }
      const elapsed = snapshot.playing ? Math.max(0, now - Number(snapshot.updatedAt)) / 1000 : 0;
      const result = {
        playing: snapshot.playing === true,
        currentTime: Math.max(0, Number(snapshot.currentTime) || 0) + elapsed,
        source: String(snapshot.source || 'shared-storage'),
      };
      window.__sodaPluginSharedPlayback = result;
      return result;
    } catch (_) {
      window.__sodaPluginSharedPlayback = undefined;
      return undefined;
    }
  }

  function syncSharedVisualPlayback(now, audio, playing, playbackTime) {
    if (!audio && !nativePlayerIndicatesPlaying()) return;
    if (now - Number(window.__sodaPluginPlaybackSnapshotAt || 0) < 250) return;
    const snapshot = {
      playing: Boolean(playing),
      currentTime: Math.max(0, Number(playbackTime) || 0),
      updatedAt: now,
      source: audio ? 'audio-element' : 'native-player-control',
    };
    try {
      localStorage.setItem(visualPlaybackStorageKey, JSON.stringify(snapshot));
      window.__sodaPluginPlaybackSnapshotAt = now;
    } catch (_) {}
  }

  function logVisualAudioDiagnostics(now, audio, playing, playbackTime, shared) {
    const audios = [...document.querySelectorAll('audio')];
    const selected = audio ? {
      paused: audio.paused,
      ended: audio.ended,
      readyState: audio.readyState,
      currentTime: Number(audio.currentTime) || 0,
      duration: Number.isFinite(audio.duration) ? audio.duration : null,
      source: audio.currentSrc || audio.src || '',
    } : null;
    const key = `${audios.length}:${playing}:${selected?.readyState || 0}:${shared?.source || 'none'}`;
    if (key === window.__sodaPluginVisualAudioDiagnosticKey
      && now - Number(window.__sodaPluginVisualAudioDiagnosticAt || 0) < 2000) return;
    window.__sodaPluginVisualAudioDiagnosticAt = now;
    window.__sodaPluginVisualAudioDiagnosticKey = key;
    debugLog('visual-audio-state', {
      audioCount: audios.length,
      playing,
      nativePlaying: nativePlayerIndicatesPlaying(),
      sharedPlayback: shared || null,
      playbackTime: Number(playbackTime.toFixed(2)),
      selected,
      visibility: document.visibilityState,
      mode: visualMode,
    });
  }

  function applyAudioSettingsToGraph() {
    if (!visualAudioContext) return;
    const setParam = (node, name, value) => {
      try {
        if (node?.[name]) node[name].setTargetAtTime(value, visualAudioContext.currentTime, 0.012);
      } catch (_) {}
    };
    setParam(visualAudioLowShelf, 'gain', clampAudioValue(audioSettings.low, -12, 12));
    setParam(visualAudioHighShelf, 'gain', clampAudioValue(audioSettings.high, -12, 12));
    visualAudioFilters.forEach((filter, index) => {
      setParam(filter, 'gain', clampAudioValue(audioSettings.bands[index], -12, 12));
    });
    setParam(visualAudioDelay, 'delayTime', 0.045 + clampAudioValue(audioSettings.ambienceDepth, 0, 100) / 100 * 0.18);
    setParam(visualAudioFeedback, 'gain', audioSettings.ambience === 'none'
      ? 0
      : 0.04 + clampAudioValue(audioSettings.ambienceStrength, 0, 100) / 100 * 0.28);
    setParam(visualAudioWetGain, 'gain', audioSettings.ambience === 'none'
      ? 0
      : clampAudioValue(audioSettings.ambienceStrength, 0, 100) / 100 * 0.22);
    setParam(visualAudioDryGain, 'gain', 1);
    setParam(visualAudioOutputGain, 'gain', 1);
  }

  function ensureVisualAudioAnalyser(audio) {
    if (!audio || visualAudioUnavailable) return visualAudioAnalyser;
    if (visualAudioElement === audio && visualAudioAnalyser) {
      if (visualAudioContext?.state === 'suspended') visualAudioContext.resume().catch(() => {});
      return visualAudioAnalyser;
    }
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      visualAudioUnavailable = true;
      debugLog('visual-audio-analyser-unavailable', { reason: 'AudioContext is not supported' });
      return undefined;
    }
    try {
      visualAudioContext = visualAudioContext || new AudioContextConstructor();
      visualAudioSource = visualAudioContext.createMediaElementSource(audio);
      visualAudioAnalyser = visualAudioContext.createAnalyser();
      visualAudioAnalyser.fftSize = 128;
      visualAudioAnalyser.smoothingTimeConstant = 0.78;
      visualAudioLowShelf = visualAudioContext.createBiquadFilter();
      visualAudioLowShelf.type = 'lowshelf';
      visualAudioLowShelf.frequency.value = 120;
      visualAudioHighShelf = visualAudioContext.createBiquadFilter();
      visualAudioHighShelf.type = 'highshelf';
      visualAudioHighShelf.frequency.value = 8000;
      visualAudioFilters = audioBandFrequencies.map(frequency => {
        const filter = visualAudioContext.createBiquadFilter();
        filter.type = 'peaking';
        filter.frequency.value = frequency;
        filter.Q.value = 1.05;
        return filter;
      });
      visualAudioDryGain = visualAudioContext.createGain();
      visualAudioWetGain = visualAudioContext.createGain();
      visualAudioDelay = visualAudioContext.createDelay(0.35);
      visualAudioFeedback = visualAudioContext.createGain();
      visualAudioOutputGain = visualAudioContext.createGain();
      let previous = visualAudioSource;
      previous.connect(visualAudioLowShelf);
      previous = visualAudioLowShelf;
      for (const filter of visualAudioFilters) {
        previous.connect(filter);
        previous = filter;
      }
      previous.connect(visualAudioHighShelf);
      visualAudioHighShelf.connect(visualAudioAnalyser);
      visualAudioAnalyser.connect(visualAudioDryGain);
      visualAudioDryGain.connect(visualAudioOutputGain);
      visualAudioAnalyser.connect(visualAudioDelay);
      visualAudioDelay.connect(visualAudioFeedback);
      visualAudioFeedback.connect(visualAudioDelay);
      visualAudioDelay.connect(visualAudioWetGain);
      visualAudioWetGain.connect(visualAudioOutputGain);
      visualAudioOutputGain.connect(visualAudioContext.destination);
      visualAudioData = new Uint8Array(visualAudioAnalyser.frequencyBinCount);
      visualAudioElement = audio;
      visualAudioPreviousSpectrum = undefined;
      visualAudioPreviousEnergy = 0;
      visualAudioPulse = 0;
      applyAudioSettingsToGraph();
      debugLog('visual-audio-analyser-ready', { fftSize: visualAudioAnalyser.fftSize });
      if (visualAudioContext.state === 'suspended') visualAudioContext.resume().catch(() => {});
      return visualAudioAnalyser;
    } catch (error) {
      visualAudioUnavailable = true;
      debugLog('visual-audio-analyser-error', { message: String(error?.message || error) });
      return undefined;
    }
  }
