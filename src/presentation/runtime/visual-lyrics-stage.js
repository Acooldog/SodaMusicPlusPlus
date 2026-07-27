  function cleanVisualLyricText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function isRenderableVisualLyricText(value) {
    const text = cleanVisualLyricText(value);
    return Boolean(text)
      && !/^(暂无歌词|暂无歌词\.\.\.|纯音乐|纯音乐，请欣赏|没有歌词|no lyrics|instrumental)$/i.test(text);
  }

  function ensureVisualLyricsStage() {
    if (!visualLyricsStageSurface) {
      visualLyricsStageSurface = document.createElement('div');
      visualLyricsStageSurface.className = 'soda-plugin-lyrics-stage-surface';
      visualLyricsStageSurface.setAttribute('aria-hidden', 'true');
      visualLyricsStageViewport = document.createElement('div');
      visualLyricsStageViewport.className = 'soda-plugin-lyrics-stage-viewport';
      visualLyricsStageSurface.appendChild(visualLyricsStageViewport);
      document.body.appendChild(visualLyricsStageSurface);
    }
    while (visualLyricsStageLines.length < 5) {
      const line = document.createElement('div');
      line.className = 'soda-plugin-mineradio-reference-line soda-plugin-lyrics-stage-line';
      line.setAttribute('data-soda-plugin-lyrics-stage-line', '');
      visualLyricsStageViewport.appendChild(line);
      visualLyricsStageLines.push(line);
    }
    return visualLyricsStageSurface;
  }

  function visualLyricCandidates(host) {
    if (!host) return [];
    const primaryNodes = [...host.querySelectorAll(
      '[class*="lyric"], [class*="lyrics"], [aria-current="true"], [data-active="true"]',
    )];
    const nodes = primaryNodes.length ? primaryNodes : [...host.querySelectorAll(
      '.line, [class*="line"], .text, [class*="text"], p, span',
    )];
    const entries = nodes.map(node => {
      const text = cleanVisualLyricText(node.textContent);
      const rect = node.getBoundingClientRect();
      const childWithSameText = [...node.children].some(child => (
        cleanVisualLyricText(child.textContent) === text
      ));
      return { node, text, rect, childWithSameText };
    }).filter(entry => (
      isRenderableVisualLyricText(entry.text)
      && entry.text.length <= 160
      && entry.rect.width > 80
      && entry.rect.height > 12
      && !entry.childWithSameText
    ));
    const unique = new Map();
    entries.sort((left, right) => left.rect.top - right.rect.top);
    entries.forEach(entry => {
      const key = `${entry.text}:${Math.round(entry.rect.top / 4)}`;
      if (!unique.has(key)) unique.set(key, entry);
    });
    return [...unique.values()];
  }

  function visualLyricWindow(host) {
    const active = findActiveVisualLyric(host);
    const knownActiveText = isRenderableVisualLyricText(active?.textContent)
      ? cleanVisualLyricText(active?.textContent) : '';
    const entries = visualLyricCandidates(host);
    const indexedActive = entries.findIndex(entry => (
      entry.node === active || entry.text === knownActiveText
    ));
    const hostRect = host.getBoundingClientRect();
    const center = hostRect.top + hostRect.height * 0.5;
    const centeredIndex = entries.reduce((best, entry, index) => {
      const entryCenter = entry.rect.top + entry.rect.height * 0.5;
      const bestCenter = entries[best]?.rect.top + entries[best]?.rect.height * 0.5;
      return Math.abs(entryCenter - center) < Math.abs(bestCenter - center) ? index : best;
    }, 0);
    const activeIndex = indexedActive >= 0 ? indexedActive : centeredIndex;
    const activeText = isRenderableVisualLyricText(active?.textContent)
      ? cleanVisualLyricText(active?.textContent)
      : (isRenderableVisualLyricText(entries[activeIndex]?.text) ? entries[activeIndex].text : '');
    const lines = [-2, -1, 0, 1, 2].map(offset => ({
      offset,
      text: entries[activeIndex + offset]?.text || (offset === 0 ? activeText : ''),
    }));
    return { activeText, lines, entries };
  }

  function hasRenderableVisualLyrics(host) {
    if (!host) return false;
    const windowState = visualLyricWindow(host);
    return Boolean(windowState.activeText) && windowState.entries.length > 0;
  }

  function renderVisualLyricsStage(host, now, audioState = {}) {
    const surface = ensureVisualLyricsStage();
    const rect = host?.getBoundingClientRect();
    if (!rect?.width || !rect?.height) return;
    visualLyricsStageHost = host;
    surface.style.left = `${Math.round(rect.left)}px`;
    surface.style.top = `${Math.round(rect.top)}px`;
    const width = Number(visualSettings.lyricsWidth) > 0 ? Number(visualSettings.lyricsWidth) : rect.width;
    const height = Number(visualSettings.lyricsHeight) > 0 ? Number(visualSettings.lyricsHeight) : rect.height;
    surface.style.width = `${Math.round(width)}px`;
    surface.style.height = `${Math.round(height)}px`;
    surface.style.transform = `translate3d(${Math.round(visualSettings.lyricsX)}px, ${Math.round(visualSettings.lyricsY)}px, 0)`;
    surface.style.setProperty('--soda-plugin-lyrics-stage-size', `${Math.max(16, Math.min(96, Number(visualSettings.lyricSize) || 30))}px`);
    const lyricWindow = visualLyricWindow(host);
    const diagnostics = {
      host: describeElement(host),
      lineCount: lyricWindow.entries.length,
      activeText: lyricWindow.activeText,
      rect: { width: rect.width, height: rect.height },
      hasSurface: Boolean(surface.isConnected),
    };
    const diagnosticKey = `${diagnostics.host}:${diagnostics.lineCount}:${diagnostics.activeText}`;
    if (diagnosticKey !== window.__sodaPluginLyricsStageDiagnosticKey
      || now - Number(window.__sodaPluginLyricsStageDiagnosticAt || 0) > 3000) {
      window.__sodaPluginLyricsStageDiagnosticKey = diagnosticKey;
      window.__sodaPluginLyricsStageDiagnosticAt = now;
      debugLog('visual-lyrics-stage-render', diagnostics);
    }
    if (lyricWindow.activeText !== visualLyricsStageText) {
      if (visualLyricsStageText && visualLyricsStageViewport) {
        visualLyricsStageExitLine?.remove();
        visualLyricsStageExitLine = document.createElement('div');
        visualLyricsStageExitLine.className = 'soda-plugin-mineradio-reference-line soda-plugin-lyrics-stage-line soda-plugin-mineradio-reference-line-exit';
        visualLyricsStageExitLine.textContent = visualLyricsStageText;
        visualLyricsStageExitLine.style.setProperty('--soda-plugin-lyrics-stage-size', `${Math.max(16, Math.min(96, Number(visualSettings.lyricSize) || 30))}px`);
        visualLyricsStageViewport.appendChild(visualLyricsStageExitLine);
        window.setTimeout(() => {
          visualLyricsStageExitLine?.remove();
          visualLyricsStageExitLine = undefined;
        }, 900);
      }
      visualLyricsStageText = lyricWindow.activeText;
      visualLyricsStageStartedAt = now;
      const activeLine = visualLyricsStageLines[2];
      if (activeLine) {
        activeLine.classList.remove('soda-plugin-mineradio-reference-line-enter');
        void activeLine.offsetWidth;
        activeLine.classList.add('soda-plugin-mineradio-reference-line-enter');
        window.setTimeout(() => activeLine.classList.remove('soda-plugin-mineradio-reference-line-enter'), 900);
      }
    }
    const lineHeight = Math.max(28, Math.min(76, height * 0.19));
    const slotHeight = Math.max(48, Math.min(132, lineHeight * 1.8));
    const beat = Math.max(0, Math.min(1.2, audioState.beat || 0));
    const pulse = Math.max(0, Math.min(1.2, audioState.pulse || 0));
    const time = now * 0.001;
    const sweep = Math.max(0, Math.min(1, (now - visualLyricsStageStartedAt) / 2200));
    lyricWindow.lines.forEach((entry, index) => {
      const line = visualLyricsStageLines[index];
      const distance = entry.offset;
      const visibility = entry.text ? (distance === 0 ? 1 : Math.max(0.12, 0.52 - Math.abs(distance) * 0.14)) : 0;
      const bob = distance === 0
        ? Math.sin(time * 1.8) * (3 + beat * 16) - beat * 16
        : Math.sin(time * 0.9 + index) * 1.2;
      const scale = distance === 0 ? 1 + beat * 0.09 + pulse * 0.04 : 0.78 + (2 - Math.abs(distance)) * 0.07;
      line.textContent = entry.text;
      line.hidden = !entry.text;
      line.dataset.sodaPluginLyricsStagePosition = String(distance);
      line.dataset.sodaPluginLyricsStageActive = String(distance === 0);
      line.style.opacity = String(visibility);
      line.style.setProperty('--soda-plugin-lyrics-stage-line-height', `${Math.round(lineHeight)}px`);
      line.style.setProperty('--soda-plugin-lyrics-stage-slot-height', `${Math.round(slotHeight)}px`);
      line.style.transform = `translate3d(0, calc(-50% + ${Math.round(distance * lineHeight + bob)}px), 0) scale(${scale.toFixed(3)})`;
      line.style.setProperty('--soda-plugin-mineradio-line-progress', `${(sweep * 100).toFixed(2)}%`);
    });
  }

  function startVisualLyricsStageLoop() {
    if (visualLyricsStageFrame) return;
    const frame = now => {
      visualLyricsStageFrame = undefined;
      if (!visualLyricsStageSurface || visualStage?.isConnected) return;
      const host = visibleLyricsHost();
      if (host && visualMode === visualModeKey && visualSettings.lyricTheme === 'particle' && !shouldUseFullscreenParticleDensity()) {
        renderVisualLyricsStage(host, now, readVisualAudioState(now));
        visualLyricsStageFrame = window.requestAnimationFrame(frame);
      }
    };
    visualLyricsStageFrame = window.requestAnimationFrame(frame);
  }

  function stopVisualLyricsStage() {
    if (visualLyricsStageFrame) window.cancelAnimationFrame(visualLyricsStageFrame);
    visualLyricsStageFrame = undefined;
    document.querySelectorAll('.soda-plugin-native-lyrics-stage-hidden').forEach(node => {
      node.classList.remove('soda-plugin-native-lyrics-stage-hidden');
    });
    visualLyricsStageSurface?.remove();
    visualLyricsStageExitLine?.remove();
    visualLyricsStageExitLine = undefined;
    visualLyricsStageSurface = undefined;
    visualLyricsStageViewport = undefined;
    visualLyricsStageHost = undefined;
    visualLyricsStageLines = [];
    visualLyricsStageText = '';
    visualLyricsStageStartedAt = 0;
  }

  function syncVisualLyricsStage(now = performance.now(), audioState = {}) {
    const host = isSodaListeningMode()
      ? undefined
      : (visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost());
    if (visualMode !== visualModeKey || visualSettings.lyricTheme === 'native' || !host) {
      clearVisualNoLyricsState();
      stopVisualLyricsStage();
      host?.classList.remove('soda-plugin-native-lyrics-stage-hidden');
      return;
    }
    const currentCover = visibleCoverElement(host) || visualStageCoverElement;
    const lyricWindow = host ? visualLyricWindow(host) : undefined;
    const hasLyrics = Boolean(lyricWindow?.activeText) && Boolean(lyricWindow?.entries?.length);
    debugLogThrottled('visual-lyrics-eligibility', {
      host: host ? describeElement(host) : null,
      visualMode,
      lyricTheme: visualSettings.lyricTheme,
      coverTheme: visualSettings.coverTheme,
      hasLyrics,
      activeText: lyricWindow?.activeText || '',
      lineCount: lyricWindow?.entries?.length || 0,
    }, 1200, 'visual-lyrics-eligibility');
    if (!hasLyrics) {
      setVisualNoLyricsState(true, host, currentCover);
      stopVisualLyricsStage();
      host.classList.remove('soda-plugin-native-lyrics-stage-hidden');
      return;
    }
    setVisualNoLyricsState(false, host, currentCover);
    if (shouldUseFullscreenParticleDensity()) {
      visualLyricsStageSurface?.classList.add('is-hidden');
      host.classList.remove('soda-plugin-native-lyrics-stage-hidden');
      return;
    }
    host.classList.add('soda-plugin-native-lyrics-stage-hidden');
    renderVisualLyricsStage(host, now, audioState);
    visualLyricsStageSurface?.classList.remove('is-hidden');
    if (!visualStage?.isConnected) startVisualLyricsStageLoop();
  }
