  function createVisualFullscreenButton() {
    if (visualFullscreenButton) return visualFullscreenButton;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'soda-plugin-visual-fullscreen-button';
    button.setAttribute(visualFullscreenMarker, '');
    button.setAttribute('aria-label', '进入全屏歌词舞台');
    button.setAttribute('aria-pressed', 'false');
    button.title = '进入全屏歌词舞台';
    const icon = document.createElement('img');
    icon.alt = '';
    icon.setAttribute('aria-hidden', 'true');
    button.appendChild(icon);
    button.addEventListener('click', event => {
      event.stopPropagation();
      toggleVisualFullscreen();
    });
    document.body.appendChild(button);
    visualFullscreenButton = button;
    syncVisualFullscreenButton();
    return button;
  }

  function syncVisualFullscreenButton() {
    if (!visualFullscreenButton) return;
    const visible = state.fullscreenBeta && Boolean(visibleLyricsHost()) && visualMode === visualModeKey;
    visualFullscreenButton.hidden = !visible;
    const fullscreen = visualFullscreenTarget || visualFullscreenProgress > 0.5;
    const icon = visualFullscreenButton.querySelector('img');
    if (icon) icon.src = fullscreen ? visualShrinkIconUrl : visualFullscreenIconUrl;
    visualFullscreenButton.setAttribute('aria-pressed', String(fullscreen));
    visualFullscreenButton.setAttribute('aria-label', fullscreen
      ? '退出全屏歌词舞台'
      : '进入全屏歌词舞台');
    visualFullscreenButton.title = fullscreen
      ? '退出全屏歌词舞台'
      : '进入全屏歌词舞台';
  }

  function requestWindowFullscreen(enabled) {
    const transport = window.transportPort;
    if (!transport || typeof transport.sendTransport !== 'function') {
      debugLog('window-fullscreen-unavailable', { enabled, reason: 'transportPort is not ready' });
      return false;
    }
    const requestId = `qishui-window-fullscreen-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      transport.sendTransport({
        type: 'method.invoke',
        fromWorkerId: 'rendererMain',
        toServiceId: 'window',
        methodName: 'setFullscreen',
        requestId,
        arguments: ['main', Boolean(enabled)],
        callbacks: {},
      });
      debugLog('window-fullscreen-request', { enabled: Boolean(enabled), requestId });
      return true;
    } catch (error) {
      debugLog('window-fullscreen-error', { enabled, message: String(error?.message || error) });
      return false;
    }
  }

  function requestWindowDevTools(force = false) {
    if (devToolsAutoOpenRequested && !force) return false;
    const transport = window.transportPort;
    if (!transport || typeof transport.sendTransport !== 'function') return false;
    const requestId = `qishui-window-devtools-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      transport.sendTransport({
        type: 'method.invoke',
        fromWorkerId: 'rendererMain',
        toServiceId: 'window',
        methodName: 'openDevTools',
        requestId,
        arguments: ['main'],
        callbacks: {},
      });
      devToolsAutoOpenRequested = true;
      debugLog('window-devtools-request', { requestId });
      return true;
    } catch (error) {
      debugLog('window-devtools-error', { message: String(error?.message || error) });
      return false;
    }
  }

  function fullscreenEase(value) {
    const clamped = Math.max(0, Math.min(1, value));
    return clamped * clamped * (3 - 2 * clamped);
  }

  function shouldUseFullscreenParticleDensity() {
    return visualFullscreenTarget || visualFullscreenProgress > 0.05;
  }

  function visualPresentationSettings() {
    return shouldUseFullscreenParticleDensity() ? visualFullscreenDefaults : visualSettings;
  }

  function syncVisualParticleDensity() {
    const useFullscreenDensity = shouldUseFullscreenParticleDensity();
    if (visualParticleDensityFullscreen === useFullscreenDensity) return;
    visualParticleDensityFullscreen = useFullscreenDensity;
    if (visualStageImage && visualStage) {
      visualParticleBuildSignature = undefined;
      buildCoverParticles(visualStageImage);
    }
  }

  function applyVisualFullscreenProgress(progress) {
    visualFullscreenProgress = Math.max(0, Math.min(1, progress));
    debugLogThrottled('visual-fullscreen-progress', {
      progress: Number(visualFullscreenProgress.toFixed(3)),
      target: visualFullscreenTarget,
      animating: visualFullscreenAnimating,
    }, 1200, 'visual-fullscreen-progress');
    syncVisualParticleDensity();
    syncVisualFullscreenCanvas();
    syncNativeCoverVisibility();
    const host = visibleLyricsHost();
    if (host) {
      applyVisualSettings(host);
      const fullscreenActive = visualFullscreenTarget || visualFullscreenProgress > 0;
      host.classList.remove('soda-plugin-mineradio-fullscreen-host');
      host.classList.remove('soda-plugin-native-visual-suppressed');
      host.classList.remove('soda-plugin-native-lyrics-suppressed');
      host.style.removeProperty('--soda-plugin-fullscreen-scale');
      host.style.removeProperty('--soda-plugin-fullscreen-lyrics-opacity');
      if (fullscreenActive) host.classList.add('soda-plugin-native-lyrics-suppressed');
      else host.classList.remove('soda-plugin-native-lyrics-suppressed');
    }
    syncVisualFullscreenButton();
  }

  function finishVisualFullscreenTransition() {
    if (visualFullscreenFinishTimer) {
      window.clearTimeout(visualFullscreenFinishTimer);
      visualFullscreenFinishTimer = undefined;
    }
    visualFullscreenAnimating = false;
    visualFullscreenProgress = visualFullscreenTarget ? 1 : 0;
    if (visualFullscreenTarget) {
      applyVisualFullscreenProgress(1);
      return;
    }
    requestWindowFullscreen(false);
    syncNativeCoverVisibility(true);
    document.querySelectorAll('.soda-plugin-mineradio-fullscreen-host').forEach(host => {
      host.classList.remove('soda-plugin-mineradio-fullscreen-host');
      host.classList.remove('soda-plugin-native-visual-suppressed');
      host.classList.remove('soda-plugin-native-lyrics-suppressed');
      host.style.removeProperty('--soda-plugin-fullscreen-scale');
      host.style.removeProperty('--soda-plugin-fullscreen-lyrics-opacity');
    });
    if (visualStage) resizeVisualStage();
    syncVisualFullscreenButton();
  }
