  function clearVisualFullscreenTransition() {
    if (visualFullscreenFinishTimer) {
      window.clearTimeout(visualFullscreenFinishTimer);
      visualFullscreenFinishTimer = undefined;
    }
    visualFullscreenAnimating = false;
    if (visualFullscreenTarget) requestWindowFullscreen(false);
    visualFullscreenTarget = false;
    visualFullscreenProgress = 0;
    syncVisualParticleDensity();
    syncVisualFullscreenCanvas();
    syncNativeCoverVisibility(true);
    clearVisualSelection();
    document.querySelectorAll('.soda-plugin-mineradio-fullscreen-host').forEach(host => {
      host.classList.remove('soda-plugin-mineradio-fullscreen-host');
      host.classList.remove('soda-plugin-native-visual-suppressed');
      host.style.removeProperty('--soda-plugin-fullscreen-scale');
      host.style.removeProperty('--soda-plugin-fullscreen-lyrics-opacity');
    });
    if (visualStage) resizeVisualStage();
    syncVisualFullscreenButton();
  }

  function toggleVisualFullscreen() {
    const host = visibleLyricsHost();
    if (!state.fullscreenBeta || visualMode !== visualModeKey || !host) {
      debugLog('visual-fullscreen-blocked', {
        enabled: state.fullscreenBeta,
        mode: visualMode,
        expectedMode: visualModeKey,
        host: host ? describeElement(host) : null,
      });
      return;
    }
    const target = !visualFullscreenTarget;
    if (target && !requestWindowFullscreen(true)) {
      showPluginToast('无法调用汽水窗口全屏接口', false);
      return;
    }
    if (target) closeVisualSettings();
    visualFullscreenTarget = target;
    syncVisualParticleDensity();
    syncNativeCoverVisibility(true);
    visualFullscreenTransitionFrom = visualFullscreenProgress;
    visualFullscreenTransitionStartedAt = performance.now();
    visualFullscreenAnimating = true;
    if (visualFullscreenFinishTimer) window.clearTimeout(visualFullscreenFinishTimer);
    const transitionDistance = Math.abs((target ? 1 : 0) - visualFullscreenTransitionFrom);
    const transitionDuration = Math.max(240, visualFullscreenTransitionDuration * transitionDistance);
    visualFullscreenFinishTimer = window.setTimeout(() => {
      if (visualFullscreenAnimating) finishVisualFullscreenTransition();
    }, transitionDuration + 500);
    if (target) {
      host?.classList.remove('soda-plugin-mineradio-fullscreen-host');
      host?.classList.remove('soda-plugin-native-visual-suppressed');
      host?.classList.add('soda-plugin-native-lyrics-suppressed');
    }
    syncVisualFullscreenButton();
    debugLog('visual-fullscreen-transition', { target });
    if (!visualStageFrame) visualStageFrame = window.requestAnimationFrame(drawVisualParticles);
  }

  function updateVisualFullscreenTransition(now) {
    if (visualFullscreenAnimating) {
      const targetProgress = visualFullscreenTarget ? 1 : 0;
      const distance = Math.abs(targetProgress - visualFullscreenTransitionFrom);
      const duration = Math.max(240, visualFullscreenTransitionDuration * distance);
      const elapsed = Math.min(1, (now - visualFullscreenTransitionStartedAt) / duration);
      const progress = visualFullscreenTransitionFrom
        + (targetProgress - visualFullscreenTransitionFrom) * fullscreenEase(elapsed);
      applyVisualFullscreenProgress(progress);
      if (elapsed >= 1) finishVisualFullscreenTransition();
    }
  }

  function resizeVisualStage() {
    if (!visualStageCanvas || !visualStage) return;
    if (visualStageCoverElement?.isConnected) positionVisualStage(visualStageCoverElement);
    const rect = visualStage.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const pixelWidth = Math.max(1, Math.floor(width * ratio));
    const pixelHeight = Math.max(1, Math.floor(height * ratio));
    const resized = visualStageCanvasWidth !== width
      || visualStageCanvasHeight !== height
      || visualStageCanvasRatio !== ratio
      || visualStageCanvas.width !== pixelWidth
      || visualStageCanvas.height !== pixelHeight;
    visualStageCanvas.style.width = `${width}px`;
    visualStageCanvas.style.height = `${height}px`;
    if (resized) {
      visualStageCanvas.width = pixelWidth;
      visualStageCanvas.height = pixelHeight;
      visualStageCanvasWidth = width;
      visualStageCanvasHeight = height;
      visualStageCanvasRatio = ratio;
      visualStageCanvas.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    if (resized && visualStageImage) buildCoverParticles(visualStageImage);
  }

  function scheduleVisualStageResize() {
    if (visualStageResizeFrame) return;
    visualStageResizeFrame = window.requestAnimationFrame(() => {
      visualStageResizeFrame = undefined;
      resizeVisualStage();
    });
  }

  function stopVisualStage(keepLyricsStage = false) {
    clearVisualFullscreenTransition();
    stopVisualFullscreenCanvas();
    if (visualStageResizeFrame) window.cancelAnimationFrame(visualStageResizeFrame);
    visualStageResizeFrame = undefined;
    if (visualStageFrame) window.cancelAnimationFrame(visualStageFrame);
    visualStageFrame = undefined;
    visualStageLastFrame = 0;
    visualStageParticles = [];
    visualParticleBuildSignature = undefined;
    visualStageCanvasWidth = 0;
    visualStageCanvasHeight = 0;
    visualStageCanvasRatio = 0;
    visualStageImage = undefined;
    visualStageImageSource = undefined;
    visualStageMissingSince = undefined;
    visualStageHostElement = undefined;
    visualStageTransitionProbeAt = 0;
    clearVisualNoLyricsState();
    setVisualCoverSourceHidden(false);
    restoreLegacyVisualCoverNodes();
    removeVisualVirtualCoverAnchor();
    visualCoveredImage = undefined;
    visualStageCoverElement = undefined;
    visualCoverContainer = undefined;
    visualCoverSourceRect = undefined;
    if (visualStage) visualStage.remove();
    visualStage = undefined;
    visualStageCanvas = undefined;
    if (!keepLyricsStage) stopVisualLyricsStage();
    if (visualResizeBound) {
      window.removeEventListener('resize', resizeVisualStage);
      visualResizeBound = false;
    }
  }

  function positionVisualStage(coverElement) {
    if (!visualStage || !coverElement) return;
    const measuredRect = coverElement.getBoundingClientRect();
    const measured = measuredRect.width && measuredRect.height ? measuredRect : visualCoverSourceRect;
    if (!measured?.width || !measured.height) return;
    const width = Number(visualSettings.coverWidth) > 0
      ? Number(visualSettings.coverWidth) : measured.width;
    const height = Number(visualSettings.coverHeight) > 0
      ? Number(visualSettings.coverHeight) : measured.height;
    const sized = {
      ...measured,
      width,
      height,
      right: measured.left + width,
      bottom: measured.top + height,
    };
    const rect = visualNoLyricsTargetRect(coverElement, sized);
    if (!rect?.width || !rect?.height) return;
    const offsetX = Number(visualSettings.coverOffsetX) || 0;
    const offsetY = Number(visualSettings.coverOffsetY) || 0;
    visualStage.style.left = `${Math.round(rect.left + offsetX)}px`;
    visualStage.style.top = `${Math.round(rect.top + offsetY)}px`;
    visualStage.style.width = `${Math.round(rect.width)}px`;
    visualStage.style.height = `${Math.round(rect.height)}px`;
  }

  function followVisualStageTransition(now) {
    const coverElement = visualStageCoverElement;
    if (!coverElement?.isConnected) {
      if (now - visualStageTransitionProbeAt >= 80) {
        visualStageTransitionProbeAt = now;
        syncVisualStage();
      }
      return;
    }
    positionVisualStage(coverElement);
    if (now - visualStageTransitionProbeAt < 80) return;
    const rect = coverElement.getBoundingClientRect();
    const outsideViewport = rect.bottom < -8
      || rect.top > window.innerHeight + 8
      || rect.right < -8
      || rect.left > window.innerWidth + 8;
    if (outsideViewport) {
      visualStageTransitionProbeAt = now;
      syncVisualStage();
    }
  }
