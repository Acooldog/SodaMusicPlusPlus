  function findActiveVisualLyric(host) {
    if (!host) return undefined;
    const candidates = [...host.querySelectorAll(
      '[class*="lyric"], [class*="lyrics"], .active, [aria-current="true"], [data-active="true"]',
    )].filter(element => {
      if (!element || element === host || !element.textContent?.trim()) return false;
      const className = typeof element.className === 'string' ? element.className.toLowerCase() : '';
      const isActive = className.includes('active')
        || element.getAttribute('aria-current') === 'true'
        || element.getAttribute('data-active') === 'true';
      const rect = element.getBoundingClientRect();
      return isActive && rect.width > 80 && rect.height > 16;
    });
    return candidates.sort((left, right) => {
      const leftRect = left.getBoundingClientRect();
      const rightRect = right.getBoundingClientRect();
      return (rightRect.width * rightRect.height) - (leftRect.width * leftRect.height);
    })[0];
  }

  function clearVisualSelection() {
    if (visualSelectedKind === 'lyric' && visualSelectedElement) {
      if (visualSelectionLyricOriginalTransform) {
        visualSelectedElement.style.setProperty('transform', visualSelectionLyricOriginalTransform);
      } else {
        visualSelectedElement.style.removeProperty('transform');
      }
    }
    if (visualStage) visualStage.style.removeProperty('transform');
    if (visualLyricsStageSurface) {
      const x = Number(visualSettings.lyricsX) || 0;
      const y = Number(visualSettings.lyricsY) || 0;
      visualLyricsStageSurface.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    }
    visualSelectionDrag = undefined;
    visualSelectedElement = undefined;
    visualSelectedKind = undefined;
    visualSelectionLyricOriginalTransform = undefined;
    visualSelectionCoverOffset = { x: 0, y: 0 };
    visualSelectionReferenceCoverOffset = { x: 0, y: 0 };
    visualSelectionLyricOffset = { x: 0, y: 0 };
    visualFullscreenLyricOffset = { x: 0, y: 0 };
    if (visualSelectionBox) visualSelectionBox.remove();
    visualSelectionBox = undefined;
  }

  function scheduleVisualSettingsSave() {
    if (visualSelectionSaveFrame) return;
    visualSelectionSaveFrame = window.requestAnimationFrame(() => {
      visualSelectionSaveFrame = undefined;
      saveVisualSettings();
    });
  }

  function selectionContainsPoint(rect, x, y) {
    return Boolean(rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
  }

  function visualLyricsActiveLineContainsPoint(x, y) {
    const line = visualLyricsStageSurface?.querySelector(
      '[data-soda-plugin-lyrics-stage-active="true"]',
    );
    return Boolean(line && selectionContainsPoint(line.getBoundingClientRect(), x, y));
  }

  function clickVisualNativeLike() {
    const player = document.querySelector('.bottom-player, [class*="bottom-player"]');
    const roots = [...new Set([player, visibleLyricsHost(), document.body].filter(Boolean))];
    const button = roots.flatMap(root => [...root.querySelectorAll('button, [role="button"], [aria-label], [title], [class*="icon"], [class*="action"], [class*="collect"], [class*="favorite"], [class*="like"], [data-testid*="like"]')])
      .filter(node => {
        const marker = [
          node.getAttribute('aria-label'),
          node.getAttribute('title'),
          node.className,
          node.textContent,
          componentProp(node, 'icon'),
        ].filter(Boolean).join(' ').toLowerCase();
        return /like|favorite|喜欢|点赞|收藏/.test(marker)
          && !/more|ellipsis|overflow|菜单/.test(marker);
      })[0];
    if (!button) {
      debugLog('lyrics-blank-double-click-like-missing', {
        player: describeElement(player),
      });
      return false;
    }
    button.click();
    debugLog('lyrics-blank-double-click-like', { button: describeElement(button) });
    return true;
  }

  function handleVisualLyricsDoubleClick(event) {
    if (visualMode !== visualModeKey || visualFullscreenTarget || visualSelectedElement
      || !visualLyricsStageSurface?.isConnected) return;
    const bounds = [visualLyricsStageSurface, visibleLyricsHost()].filter(Boolean)
      .map(node => node.getBoundingClientRect());
    if (!bounds.some(rect => selectionContainsPoint(rect, event.clientX, event.clientY))
      || visualLyricsActiveLineContainsPoint(event.clientX, event.clientY)) return;
    if (clickVisualNativeLike()) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  function applyVisualSelectionOffset() {
    if (visualSelectedKind === 'cover' && visualStage) {
      visualStage.style.removeProperty('transform');
      positionVisualStage(visualStageCoverElement);
    }
    if (visualSelectedKind === 'lyrics-stage' && visualLyricsStageSurface) {
      visualLyricsStageSurface.style.transform = `translate3d(${visualSelectionLyricOffset.x}px, ${visualSelectionLyricOffset.y}px, 0)`;
    }
    if (visualSelectedKind === 'lyric' && visualSelectedElement) {
      const original = visualSelectionLyricOriginalTransform && visualSelectionLyricOriginalTransform !== 'none'
        ? `${visualSelectionLyricOriginalTransform} `
        : '';
      visualSelectedElement.style.setProperty(
        'transform',
        `${original}translate(${visualSelectionLyricOffset.x}px, ${visualSelectionLyricOffset.y}px)`,
        'important',
      );
    }
    if (visualSelectedKind === 'fullscreen-lyric') {
      visualFullscreenLyricOffset = {
        x: visualSelectionLyricOffset.x,
        y: visualSelectionLyricOffset.y,
      };
    }
  }

  function updateVisualSelectionBox() {
    if (!visualSelectionBox) return;
    if (!visualSelectedElement?.isConnected) {
      clearVisualSelection();
      return;
    }
    const rect = visualSelectedKind === 'fullscreen-lyric'
      ? visualFullscreenLyricRect
      : visualSelectedKind === 'reference-cover'
        ? visualFullscreenReferenceCoverRect
        : visualSelectedElement.getBoundingClientRect();
    if (!rect) return;
    visualSelectionBox.style.left = `${Math.round(rect.left - 6)}px`;
    visualSelectionBox.style.top = `${Math.round(rect.top - 6)}px`;
    visualSelectionBox.style.width = `${Math.max(12, Math.round(rect.width + 12))}px`;
    visualSelectionBox.style.height = `${Math.max(12, Math.round(rect.height + 12))}px`;
    if (visualSelectedKind === 'lyrics-stage') {
      const slider = visualSelectionBox.querySelector('[data-soda-plugin-visual-size]');
      if (slider) slider.value = String(visualSettings.lyricSize);
    }
  }

  function selectVisualElement(element, kind) {
    if (!element) return;
    if (visualSelectedElement === element && visualSelectedKind === kind) {
      updateVisualSelectionBox();
      return;
    }
    clearVisualSelection();
    visualSelectedElement = element;
    visualSelectedKind = kind;
    if (kind === 'lyric') {
      visualSelectionLyricOriginalTransform = element.style.transform;
    }
    if (kind === 'lyrics-stage') {
      visualSelectionLyricOffset = {
        x: Number(visualSettings.lyricsX) || 0,
        y: Number(visualSettings.lyricsY) || 0,
      };
    }
    if (kind === 'cover') {
      visualSelectionCoverOffset = {
        x: Number(visualSettings.coverOffsetX) || 0,
        y: Number(visualSettings.coverOffsetY) || 0,
      };
    }
    visualSelectionBox = document.createElement('div');
    visualSelectionBox.className = 'soda-plugin-visual-selection-box';
    visualSelectionBox.setAttribute('aria-label', '\u62d6\u52a8\u8c03\u6574\u4f4d\u7f6e');
    if (kind === 'lyrics-stage') {
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'soda-plugin-visual-selection-size';
      slider.setAttribute('data-soda-plugin-visual-size', '');
      slider.min = '16';
      slider.max = '96';
      slider.step = '1';
      slider.value = String(visualSettings.lyricSize);
      slider.title = '\u8c03\u6574\u6b4c\u8bcd\u5927\u5c0f';
      slider.addEventListener('input', event => {
        event.stopPropagation();
        visualSettings.lyricSize = Math.max(16, Math.min(96, Number(event.currentTarget.value) || 30));
        scheduleVisualSettingsSave();
        applyVisualSettings(visibleLyricsHost());
        updateVisualSelectionBox();
      });
      slider.addEventListener('pointerdown', event => event.stopPropagation());
      visualSelectionBox.appendChild(slider);

    }
    if (kind === 'lyrics-stage' || kind === 'cover') {
      const resizeHandle = document.createElement('div');
      resizeHandle.className = 'soda-plugin-visual-selection-resize';
      resizeHandle.setAttribute('data-soda-plugin-visual-resize', '');
      resizeHandle.setAttribute('aria-label', kind === 'cover'
        ? '\u8c03\u6574\u5c01\u9762\u5927\u5c0f' : '\u8c03\u6574\u6b4c\u8bcd\u5bb9\u5668\u5927\u5c0f');
      resizeHandle.addEventListener('pointerdown', event => {
        event.preventDefault();
        event.stopPropagation();
        resizeHandle.setPointerCapture?.(event.pointerId);
        beginVisualSelectionResize(event);
      });
      visualSelectionBox.appendChild(resizeHandle);
    }
    document.body.appendChild(visualSelectionBox);
    updateVisualSelectionBox();
  }

  function beginVisualSelectionDrag(event) {
    if (!visualSelectedElement || !visualSelectedKind) return;
    event.preventDefault();
    visualSelectionDrag = {
      startX: event.clientX,
      startY: event.clientY,
      coverX: visualSelectionCoverOffset.x,
      coverY: visualSelectionCoverOffset.y,
      referenceCoverX: visualSelectionReferenceCoverOffset.x,
      referenceCoverY: visualSelectionReferenceCoverOffset.y,
      lyricX: visualSelectionLyricOffset.x,
      lyricY: visualSelectionLyricOffset.y,
      mode: 'drag',
    };
  }

  function beginVisualSelectionResize(event) {
    if (!['lyrics-stage', 'cover'].includes(visualSelectedKind) || !visualSelectedElement) return;
    const rect = visualSelectedElement.getBoundingClientRect();
    visualSelectionDrag = {
      startX: event.clientX,
      startY: event.clientY,
      width: visualSelectedKind === 'cover'
        ? (Number(visualSettings.coverWidth) || rect.width)
        : (Number(visualSettings.lyricsWidth) || rect.width),
      height: visualSelectedKind === 'cover'
        ? (Number(visualSettings.coverHeight) || rect.height)
        : (Number(visualSettings.lyricsHeight) || rect.height),
      mode: 'resize',
    };
  }

  function handleVisualSelectionPointerDown(event) {
    if (visualMode !== visualModeKey || isSodaListeningMode()) {
      clearVisualSelection();
      return;
    }
    if (visualSelectionBox?.contains(event.target)) {
      if (event.target?.closest?.('[data-soda-plugin-visual-size], [data-soda-plugin-visual-resize]')) return;
      beginVisualSelectionDrag(event);
      return;
    }
    if (!visualFullscreenTarget && visualStage?.isConnected
      && selectionContainsPoint(visualStage.getBoundingClientRect(), event.clientX, event.clientY)) {
      selectVisualElement(visualStage, 'cover');
      beginVisualSelectionDrag(event);
      return;
    }
    if (!visualFullscreenTarget && visualLyricsStageSurface?.isConnected
      && selectionContainsPoint(visualLyricsStageSurface.getBoundingClientRect(), event.clientX, event.clientY)) {
      if (visualLyricsActiveLineContainsPoint(event.clientX, event.clientY)) {
        selectVisualElement(visualLyricsStageSurface, 'lyrics-stage');
        beginVisualSelectionDrag(event);
      } else {
        clearVisualSelection();
      }
      return;
    }
    if (!visualFullscreenTarget) {
      clearVisualSelection();
      return;
    }
    const x = event.clientX;
    const y = event.clientY;
    if (visualFullscreenReferenceCoverRect
      && selectionContainsPoint(visualFullscreenReferenceCoverRect, x, y)) {
      selectVisualElement(visualFullscreenCanvas, 'reference-cover');
      beginVisualSelectionDrag(event);
      return;
    }
    if (visualFullscreenCanvas && selectionContainsPoint(visualFullscreenLyricRect, x, y)) {
      selectVisualElement(visualFullscreenCanvas, 'fullscreen-lyric');
      beginVisualSelectionDrag(event);
      return;
    }
    if (visualStage && selectionContainsPoint(visualStage.getBoundingClientRect(), x, y)) {
      selectVisualElement(visualStage, 'cover');
      beginVisualSelectionDrag(event);
      return;
    }
    const host = !isSodaListeningMode() && visualStageHostElement?.isConnected
      ? visualStageHostElement : visibleLyricsHost();
    const lyric = findActiveVisualLyric(host);
    if (lyric && selectionContainsPoint(lyric.getBoundingClientRect(), x, y)) {
      selectVisualElement(lyric, 'lyric');
      beginVisualSelectionDrag(event);
      return;
    }
    clearVisualSelection();
  }
