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

  function selectionContainsPoint(rect, x, y) {
    return Boolean(rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
  }

  function applyVisualSelectionOffset() {
    if (visualSelectedKind === 'cover' && visualStage) {
      visualStage.style.transform = `translate(${visualSelectionCoverOffset.x}px, ${visualSelectionCoverOffset.y}px)`;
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
    if (!visualSelectionBox || !visualSelectedElement?.isConnected) return;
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
    visualSelectionBox = document.createElement('div');
    visualSelectionBox.className = 'soda-plugin-visual-selection-box';
    visualSelectionBox.setAttribute('aria-label', '\u62d6\u52a8\u8c03\u6574\u4f4d\u7f6e');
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
    };
  }

  function handleVisualSelectionPointerDown(event) {
    if (visualMode !== visualModeKey || !visualFullscreenTarget) return;
    if (visualSelectionBox?.contains(event.target)) {
      beginVisualSelectionDrag(event);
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
    const host = visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost();
    const lyric = findActiveVisualLyric(host);
    if (lyric && selectionContainsPoint(lyric.getBoundingClientRect(), x, y)) {
      selectVisualElement(lyric, 'lyric');
      beginVisualSelectionDrag(event);
    }
  }
