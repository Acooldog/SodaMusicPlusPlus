  function visualNoLyricsText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function visualNoLyricsFrame(host) {
    const rect = host?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return undefined;
    return {
      left: Math.max(0, rect.left),
      top: Math.max(0, rect.top),
      width: Math.min(window.innerWidth, rect.width),
      height: Math.min(window.innerHeight, rect.height),
    };
  }

  function visualNoLyricsTargetRect(coverElement, measuredRect = coverElement?.getBoundingClientRect()) {
    if (!measuredRect?.width || !measuredRect.height || !visualNoLyricsActive) return measuredRect;
    const frame = visualNoLyricsFrame(visualNoLyricsHost);
    if (!frame) return measuredRect;
    return {
      ...measuredRect,
      left: frame.left + (frame.width - measuredRect.width) * 0.5,
      top: frame.top + (frame.height - measuredRect.height) * 0.5,
      right: frame.left + (frame.width + measuredRect.width) * 0.5,
      bottom: frame.top + (frame.height + measuredRect.height) * 0.5,
    };
  }

  function visualNoLyricsRhythmOffset(audioState = {}, now = performance.now()) {
    const beat = Math.max(0, Math.min(1.35, Number(audioState.beat) || 0));
    const pulse = Math.max(0, Math.min(1.35, Number(audioState.pulse) || 0));
    const time = now * 0.001;
    return {
      x: Math.sin(time * 1.8) * (1.2 + beat * 4.8) + Math.sin(time * 3.1) * pulse * 1.6,
      y: Math.cos(time * 1.35) * (1.1 + pulse * 3.2) - beat * 7.5,
    };
  }

  function visualNoLyricsNodeIsExcluded(node, host, coverContainer) {
    if (!node || node === host || node === coverContainer || node.contains(coverContainer)) return true;
    if (node.closest('.bottom-player, [data-soda-plugin-visual-drawer], [data-soda-plugin-visual-trigger]')) return true;
    if (node.closest('.soda-plugin-lyrics-stage-surface, .soda-plugin-mineradio-stage')) return true;
    const className = String(node.className || '').toLowerCase();
    return className.includes('lyric') || className.includes('lyrics');
  }

  function collectVisualNoLyricsDetails(host, coverElement) {
    const coverContainer = coverContainerForElement(coverElement) || coverElement;
    if (!host || !coverContainer) return [];
    const coverRect = coverContainer.getBoundingClientRect();
    const selectors = [
      'h1', 'h2', 'h3', 'button', '[role="button"]',
      '[class*="title"]', '[class*="artist"]', '[class*="author"]',
      '[class*="singer"]', '[class*="favorite"]', '[class*="like"]',
      '[class*="collect"]', '[aria-label*="喜欢"]', '[aria-label*="点赞"]',
    ].join(', ');
    return [...host.querySelectorAll(selectors)].filter(node => {
      if (visualNoLyricsNodeIsExcluded(node, host, coverContainer)) return false;
      const rect = node.getBoundingClientRect();
      const text = visualNoLyricsText(node.textContent);
      const className = String(node.className || '').toLowerCase();
      const named = /title|artist|author|singer|favorite|like|collect/.test(className)
        || /喜欢|点赞|收藏/.test(String(node.getAttribute('aria-label') || ''));
      const metadataPosition = rect.top >= coverRect.top - 12
        && rect.top <= coverRect.bottom + coverRect.height * 1.8;
      return rect.width > 0 && rect.height > 0 && metadataPosition
        && (named || (text && text.length <= 80 && rect.top >= coverRect.bottom - 8));
    });
  }

  function applyVisualNoLyricsCoverMotion(coverElement) {
    const coverContainer = coverContainerForElement(coverElement) || coverElement;
    if (!coverContainer) return;
    const measuredRect = coverContainer.getBoundingClientRect();
    const targetRect = visualNoLyricsTargetRect(coverContainer, measuredRect);
    const x = targetRect ? targetRect.left - measuredRect.left : 0;
    const y = targetRect ? targetRect.top - measuredRect.top : 0;
    const nodes = new Set([coverElement, coverContainer].filter(Boolean));
    nodes.forEach(node => {
      node.classList.toggle('soda-plugin-no-lyrics-cover', visualNoLyricsActive);
      if (visualNoLyricsActive) {
        node.style.setProperty('--soda-plugin-no-lyrics-base-x', `${Math.round(x)}px`);
        node.style.setProperty('--soda-plugin-no-lyrics-base-y', `${Math.round(y)}px`);
        node.style.translate = 'calc(var(--soda-plugin-no-lyrics-base-x) + var(--soda-plugin-no-lyrics-rhythm-x, 0px)) calc(var(--soda-plugin-no-lyrics-base-y) + var(--soda-plugin-no-lyrics-rhythm-y, 0px))';
      }
      else node.style.removeProperty('translate');
    });
  }

  function updateVisualNoLyricsRhythm(audioState = {}, now = performance.now()) {
    const offset = visualNoLyricsRhythmOffset(audioState, now);
    const intensity = visualNoLyricsActive ? 1 : 0.34;
    if (visualStage) visualStage.style.translate = `${(offset.x * intensity).toFixed(2)}px ${(offset.y * intensity).toFixed(2)}px`;
    const cover = visualStageCoverElement || visualCoveredImage;
    const coverContainer = visualCoverContainer || coverContainerForElement(cover);
    [cover, coverContainer].filter(Boolean).forEach(node => {
      const x = offset.x * intensity;
      const y = offset.y * intensity;
      node.style.setProperty('--soda-plugin-no-lyrics-rhythm-x', `${x.toFixed(2)}px`);
      node.style.setProperty('--soda-plugin-no-lyrics-rhythm-y', `${y.toFixed(2)}px`);
      node.style.translate = visualNoLyricsActive
        ? 'calc(var(--soda-plugin-no-lyrics-base-x) + var(--soda-plugin-no-lyrics-rhythm-x)) calc(var(--soda-plugin-no-lyrics-base-y) + var(--soda-plugin-no-lyrics-rhythm-y))'
        : `${x.toFixed(2)}px ${y.toFixed(2)}px`;
    });
  }

  function clearVisualNoLyricsState() {
    visualNoLyricsCandidateSince = undefined;
    visualNoLyricsActive = false;
    visualNoLyricsHost = undefined;
    visualNoLyricsDetails.forEach(node => node.classList.remove('soda-plugin-no-lyrics-detail'));
    visualNoLyricsDetails = [];
    [visualStageCoverElement, visualCoveredImage, visualCoverContainer].filter(Boolean).forEach(node => {
      node.classList.remove('soda-plugin-no-lyrics-cover');
      node.style.removeProperty('translate');
      node.style.removeProperty('--soda-plugin-no-lyrics-rhythm-x');
      node.style.removeProperty('--soda-plugin-no-lyrics-rhythm-y');
      node.style.removeProperty('--soda-plugin-no-lyrics-base-x');
      node.style.removeProperty('--soda-plugin-no-lyrics-base-y');
    });
    visualStage?.style.removeProperty('translate');
    visualStage?.classList.remove('soda-plugin-no-lyrics-stage');
  }

  function setVisualNoLyricsState(active, host, coverElement) {
    if (!active) {
      clearVisualNoLyricsState();
      if (visualStage && coverElement) positionVisualStage(coverElement);
      return;
    }
    const now = performance.now();
    if (visualNoLyricsCandidateSince === undefined) visualNoLyricsCandidateSince = now;
    if (now - visualNoLyricsCandidateSince < 420) return;
    const resolvedHost = host || visualNoLyricsHost || visibleLyricsHost();
    const resolvedCover = coverElement || visualStageCoverElement || (resolvedHost && visibleCoverElement(resolvedHost));
    if (!resolvedHost || !resolvedCover) return;
    const changed = !visualNoLyricsActive || visualNoLyricsHost !== resolvedHost;
    visualNoLyricsActive = true;
    visualNoLyricsHost = resolvedHost;
    if (changed) {
      visualNoLyricsDetails.forEach(node => node.classList.remove('soda-plugin-no-lyrics-detail'));
      visualNoLyricsDetails = collectVisualNoLyricsDetails(resolvedHost, resolvedCover);
      visualNoLyricsDetails.forEach(node => node.classList.add('soda-plugin-no-lyrics-detail'));
      debugLog('visual-no-lyrics-state', {
        active: true,
        host: describeElement(resolvedHost),
        details: visualNoLyricsDetails.slice(0, 12).map(describeElement),
      });
    }
    visualStage?.classList.add('soda-plugin-no-lyrics-stage');
    applyVisualNoLyricsCoverMotion(resolvedCover);
    if (visualStage && resolvedCover) positionVisualStage(resolvedCover);
  }
