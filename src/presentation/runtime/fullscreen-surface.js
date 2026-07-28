  function handleVisualSelectionPointerMove(event) {
    if (!visualSelectionDrag) return;
    const deltaX = event.clientX - visualSelectionDrag.startX;
    const deltaY = event.clientY - visualSelectionDrag.startY;
    if (visualSelectionDrag.mode === 'resize' && visualSelectedKind === 'lyrics-stage') {
      visualSettings.lyricsWidth = Math.max(240, Math.min(1800, Math.round(visualSelectionDrag.width + deltaX)));
      visualSettings.lyricsHeight = Math.max(120, Math.min(1200, Math.round(visualSelectionDrag.height + deltaY)));
      scheduleVisualSettingsSave();
      updateVisualSelectionBox();
      return;
    }
    if (visualSelectionDrag.mode === 'resize' && visualSelectedKind === 'cover') {
      visualSettings.coverWidth = Math.max(160, Math.min(1800, Math.round(visualSelectionDrag.width + deltaX)));
      visualSettings.coverHeight = Math.max(160, Math.min(1800, Math.round(visualSelectionDrag.height + deltaY)));
      positionVisualStage(visualStageCoverElement);
      scheduleVisualStageResize();
      scheduleVisualSettingsSave();
      updateVisualSelectionBox();
      return;
    }
    if (visualSelectedKind === 'cover') {
      visualSelectionCoverOffset = {
        x: visualSelectionDrag.coverX + deltaX,
        y: visualSelectionDrag.coverY + deltaY,
      };
      visualSettings.coverOffsetX = Math.max(-1200, Math.min(1200, visualSelectionCoverOffset.x));
      visualSettings.coverOffsetY = Math.max(-900, Math.min(900, visualSelectionCoverOffset.y));
      positionVisualStage(visualStageCoverElement);
      scheduleVisualSettingsSave();
    } else if (visualSelectedKind === 'lyric') {
      visualSelectionLyricOffset = {
        x: visualSelectionDrag.lyricX + deltaX,
        y: visualSelectionDrag.lyricY + deltaY,
      };
    } else if (visualSelectedKind === 'lyrics-stage') {
      visualSelectionLyricOffset = {
        x: visualSelectionDrag.lyricX + deltaX,
        y: visualSelectionDrag.lyricY + deltaY,
      };
      visualSettings.lyricsX = Math.max(-480, Math.min(480, Math.round(visualSelectionLyricOffset.x)));
      visualSettings.lyricsY = Math.max(-360, Math.min(360, Math.round(visualSelectionLyricOffset.y)));
      scheduleVisualSettingsSave();
    } else if (visualSelectedKind === 'reference-cover') {
      visualSelectionReferenceCoverOffset = {
        x: visualSelectionDrag.referenceCoverX + deltaX,
        y: visualSelectionDrag.referenceCoverY + deltaY,
      };
    }
    applyVisualSelectionOffset();
    updateVisualSelectionBox();
  }

  function handleVisualSelectionPointerUp() {
    if (visualSelectionDrag) saveVisualSettings();
    visualSelectionDrag = undefined;
  }

  function bindVisualSelection() {
    if (visualSelectionBound) return;
    visualSelectionBound = true;
    document.addEventListener('pointerdown', handleVisualSelectionPointerDown, true);
    document.addEventListener('dblclick', handleVisualLyricsDoubleClick, true);
    window.addEventListener('pointermove', handleVisualSelectionPointerMove);
    window.addEventListener('pointerup', handleVisualSelectionPointerUp);
    window.addEventListener('pointercancel', handleVisualSelectionPointerUp);
  }

  function ensureVisualFullscreenMineradioStage() {
    if (!visualFullscreenSurface) return;
    if (!visualFullscreenMineradioWrap) {
      visualFullscreenMineradioWrap = document.createElement('div');
      visualFullscreenMineradioWrap.className = 'soda-plugin-mineradio-reference-wrap';
      visualFullscreenMineradioWrap.setAttribute('aria-hidden', 'true');
      visualFullscreenSurface.appendChild(visualFullscreenMineradioWrap);
    }
    if (!visualFullscreenMineradioStage) {
      visualFullscreenMineradioStage = document.createElement('div');
      visualFullscreenMineradioStage.className = 'soda-plugin-mineradio-reference-stage';
      visualFullscreenMineradioStage.setAttribute('aria-hidden', 'true');
      const viewport = document.createElement('div');
      viewport.className = 'soda-plugin-mineradio-reference-lyric-viewport';
      const line = document.createElement('div');
      line.className = 'soda-plugin-mineradio-reference-line';
      line.textContent = 'Mineradio';
      viewport.appendChild(line);
      visualFullscreenMineradioStage.appendChild(viewport);
      visualFullscreenMineradioLine = line;
      visualFullscreenMineradioWrap.appendChild(visualFullscreenMineradioStage);
    }
    return visualFullscreenMineradioStage;
  }

  function ensureVisualFullscreenCanvas() {
    if (!visualFullscreenSurface) {
      visualFullscreenSurface = document.createElement('div');
      visualFullscreenSurface.className = 'soda-plugin-mineradio-fullscreen-surface';
      visualFullscreenSurface.setAttribute('aria-hidden', 'true');
      document.body.appendChild(visualFullscreenSurface);
    }
    if (!visualFullscreenCanvas) {
      visualFullscreenCanvas = document.createElement('canvas');
      visualFullscreenCanvas.className = 'soda-plugin-mineradio-fullscreen-canvas';
      visualFullscreenCanvas.setAttribute('aria-hidden', 'true');
      visualFullscreenSurface.appendChild(visualFullscreenCanvas);
    }
    ensureVisualFullscreenMineradioStage();
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(1, Math.round(window.innerWidth));
    const height = Math.max(1, Math.round(window.innerHeight));
    const pixelWidth = Math.max(1, Math.floor(width * ratio));
    const pixelHeight = Math.max(1, Math.floor(height * ratio));
    if (visualFullscreenCanvasWidth !== width
      || visualFullscreenCanvasHeight !== height
      || visualFullscreenCanvasRatio !== ratio
      || visualFullscreenCanvas.width !== pixelWidth
      || visualFullscreenCanvas.height !== pixelHeight) {
      visualFullscreenCanvas.width = pixelWidth;
      visualFullscreenCanvas.height = pixelHeight;
      visualFullscreenCanvas.style.width = `${width}px`;
      visualFullscreenCanvas.style.height = `${height}px`;
      visualFullscreenCanvasWidth = width;
      visualFullscreenCanvasHeight = height;
      visualFullscreenCanvasRatio = ratio;
      visualFullscreenCanvas.getContext('2d').setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    visualFullscreenCanvas.style.opacity = String(Math.max(0, Math.min(1, visualFullscreenProgress)));
    return visualFullscreenCanvas;
  }

  function stopVisualFullscreenCanvas() {
    if (visualFullscreenSurface) visualFullscreenSurface.remove();
    else if (visualFullscreenCanvas) visualFullscreenCanvas.remove();
    visualFullscreenSurface = undefined;
    visualFullscreenCanvas = undefined;
    visualFullscreenMineradioStage = undefined;
    visualFullscreenMineradioWrap = undefined;
    visualFullscreenMineradioLine = undefined;
    visualFullscreenMineradioLineText = '';
    visualFullscreenMineradioLive.lift = 0;
    visualFullscreenMineradioLive.scale = 1;
    visualFullscreenMineradioLive.glow = 0;
    visualFullscreenMineradioLive.spark = 0;
    visualFullscreenCanvasWidth = 0;
    visualFullscreenCanvasHeight = 0;
    visualFullscreenCanvasRatio = 0;
    visualNativeCoverSyncAt = 0;
    visualFullscreenLyricText = '';
    visualFullscreenLyricStartedAt = 0;
    visualFullscreenLyricRect = undefined;
    visualFullscreenReferenceCoverRect = undefined;
  }

  function syncVisualFullscreenCanvas() {
    if (shouldUseFullscreenParticleDensity()) ensureVisualFullscreenCanvas();
    else stopVisualFullscreenCanvas();
    if (visualStage) visualStage.style.opacity = '1';
    if (visualStage) {
      visualStage.classList.toggle(
        'soda-plugin-mineradio-stage-source-surface',
        shouldUseFullscreenParticleDensity(),
      );
    }
  }
