  function localPathToFileUrl(path) {
    const value = String(path || '').trim();
    if (!value) return '';
    if (/^(?:file|app|https?):\/\//i.test(value)) return value;
    return `file:///${value.replace(/\\/g, '/')}`;
  }

  function stopVisualBackground() {
    if (!visualBackground) return;
    visualBackground.pause?.();
    visualBackground.removeAttribute('src');
    visualBackground.load?.();
    visualBackground.remove();
    visualBackground = undefined;
    visualBackgroundSource = undefined;
  }

  function backgroundMediaKind(path) {
    return /\.(?:mp4|webm|mov|m4v|avi|wmv|mkv)$/i.test(String(path || '')) ? 'video' : 'image';
  }

  function syncVisualBackground() {
    if (visualMode !== visualModeKey) {
      stopVisualBackground();
      return;
    }
    const source = localPathToFileUrl(visualSettings.backgroundPath);
    if (!source) {
      stopVisualBackground();
      return;
    }
    const kind = backgroundMediaKind(visualSettings.backgroundPath);
    const expectedTag = kind === 'video' ? 'VIDEO' : 'IMG';
    if (!visualBackground || visualBackground.tagName !== expectedTag) {
      stopVisualBackground();
      visualBackground = document.createElement(kind);
      visualBackground.className = 'soda-plugin-mineradio-background';
      visualBackground.setAttribute('aria-hidden', 'true');
      if (kind === 'video') {
        visualBackground.muted = true;
        visualBackground.loop = true;
        visualBackground.autoplay = true;
        visualBackground.playsInline = true;
        visualBackground.preload = 'auto';
      } else {
        visualBackground.alt = '';
        visualBackground.draggable = false;
      }
      visualBackground.addEventListener(kind === 'video' ? 'loadeddata' : 'load', () => {
        debugLog('visual-background-loaded', {
          kind,
          source: visualBackgroundSource,
        });
      });
      visualBackground.addEventListener('error', event => {
        debugLog('visual-background-load-error', {
          kind,
          source: visualBackgroundSource,
          message: event?.message || 'media load failed',
        });
      });
      document.body.appendChild(visualBackground);
    }
    visualBackground.style.setProperty('--soda-plugin-background-blur', `${visualSettings.backgroundBlur}px`);
    if (visualBackgroundSource !== source) {
      visualBackgroundSource = source;
      if (kind === 'video') visualBackground.poster = localPathToFileUrl(visualWallpaperPreviewPath);
      visualBackground.src = source;
      visualBackground.load?.();
      debugLog('visual-background-source', { kind, source });
    }
    if (kind === 'video') {
      visualBackground.play().catch(error => {
        debugLog('visual-background-play-error', { message: String(error?.message || error), source });
      });
    }
  }

  function syncNativeLyricsBackdrop(host = visibleLyricsHost()) {
    document.querySelectorAll('.soda-plugin-native-lyrics-backdrop-disabled').forEach(node => {
      node.classList.remove('soda-plugin-native-lyrics-backdrop-disabled');
    });
    if (!visualSettings.disableNativeLyricsBackdrop || !host) return;
    const candidates = [host];
    let cursor = host.parentElement;
    for (let depth = 0; cursor && cursor !== document.body && depth < 6; depth += 1, cursor = cursor.parentElement) {
      candidates.push(cursor);
    }
    const applied = candidates.filter(node => {
      if (!node || node === visualStage || node === visualBackground || node.hasAttribute(visualStageMarker)) return false;
      const rect = node.getBoundingClientRect();
      return rect.width >= window.innerWidth * 0.55 && rect.height >= window.innerHeight * 0.35;
    });
    applied.forEach(node => node.classList.add('soda-plugin-native-lyrics-backdrop-disabled'));
    if (applied.length) {
      debugLog('native-lyrics-backdrop-disabled', {
        count: applied.length,
        nodes: applied.slice(0, 4).map(node => describeElement(node)),
      });
    }
  }

  function applyVisualSettings(host) {
    if (!host) return;
    const presentation = visualPresentationSettings();
    host.style.setProperty('--soda-plugin-lyrics-color', presentation.lyricColor);
    host.style.setProperty('--soda-plugin-lyrics-font', presentation.lyricFont);
    host.style.setProperty('--soda-plugin-lyrics-size', `${presentation.lyricSize}px`);
    syncNativeLyricsBackdrop(host);
    syncVisualBackground();
  }

  function createVisualSettingRow(labelText, control) {
    const row = document.createElement('label');
    row.className = 'soda-plugin-visual-setting-row';
    const label = document.createElement('span');
    label.textContent = labelText;
    row.append(label, control);
    return row;
  }

  function closeVisualSettings() {
    visualSettingsOpen = false;
    if (!visualDrawer) return;
    visualDrawer.card?.classList.remove('settings-open');
    visualDrawer.settingsPanel.hidden = true;
  }

  function openVisualSettings() {
    if (!visualDrawer || shouldUseFullscreenParticleDensity()) return;
    visualSettingsOpen = true;
    visualDrawer.card?.classList.add('settings-open');
    visualDrawer.settingsPanel.hidden = false;
    visualDrawer.coverX.value = String(visualSettings.coverX);
    visualDrawer.coverY.value = String(visualSettings.coverY);
    visualDrawer.lyricFont.value = visualSettings.lyricFont;
    visualDrawer.lyricColor.value = visualSettings.lyricColor;
    visualDrawer.lyricSize.value = String(visualSettings.lyricSize);
    visualDrawer.particleCount.value = String(visualSettings.particleCount);
    visualDrawer.rhythmEffect.value = visualSettings.rhythmEffect;
    visualDrawer.backgroundPath.value = visualSettings.backgroundPath;
    visualDrawer.backgroundBlur.value = String(visualSettings.backgroundBlur);
    visualDrawer.nativeBackdrop.value = visualSettings.disableNativeLyricsBackdrop ? 'disabled' : 'keep';
  }

  function bindVisualSetting(control, key, transform = value => value) {
    const eventName = control.tagName === 'SELECT' ? 'change' : 'input';
    control.addEventListener(eventName, () => {
      if (shouldUseFullscreenParticleDensity() && key !== 'backgroundPath' && key !== 'backgroundBlur') return;
      visualSettings[key] = transform(control.value);
      saveVisualSettings();
      applyVisualSettings(visibleLyricsHost());
      if (key === 'backgroundPath' || key === 'backgroundBlur') syncVisualBackground();
      if ((key === 'coverX' || key === 'coverY' || key === 'particleCount') && visualStageImage) {
        buildCoverParticles(visualStageImage);
      }
    });
  }

  function hasVisibleLyricsContent(host) {
    const semanticHost = host.matches(
      '.lyric, .lyrics, .lyrics-container, .lyrics-view, .lyric-viewport, [class*="lyric"], [class*="Lyrics"], [class*="lyrics"], [data-testid*="lyric"], [data-testid*="lyrics"], [data-soda-lyrics]',
    );
    if (semanticHost && String(host.textContent || '').trim()) return true;
    return [...host.querySelectorAll(
      '[class*="lyric"], [class*="lyrics"], [aria-current="true"], [data-active="true"], .line, [class*="line"], p',
    )].some(node => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return String(node.textContent || '').trim().length > 0
        && rect.width > 80 && rect.height > 12
        && style.display !== 'none' && style.visibility !== 'hidden';
    });
  }

  function isSodaListeningMode() {
    const active = [...document.querySelectorAll(
      '.nav-item.active, .nav-item.is-active, .nav-item.selected, .nav-item.current, [role="tab"][aria-selected="true"], [aria-current="page"], a.active, button.active, [class*="nav"][class*="active"], [class*="menu"][class*="active"], [class*="item"][class*="selected"]',
    )].filter(node => String(node.textContent || '').replace(/\s+/g, '').trim() === '\u542c\u6b4c\u6a21\u5f0f');
    if (!active.length) return false;
    const lyricCandidates = [...document.querySelectorAll(
      '.lyric, .lyrics, .lyrics-container, .lyrics-view, .lyric-viewport, .scene-mode, [class*="lyric"], [class*="Lyrics"], [class*="lyrics"], [class*="scene-mode"], [data-testid*="lyric"], [data-testid*="lyrics"], [data-soda-lyrics]',
    )].filter(node => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 240 && rect.height > 40
        && style.display !== 'none' && style.visibility !== 'hidden'
        && hasVisibleLyricsContent(node);
    });
    return lyricCandidates.length === 0;
  }

  function visibleLyricsHost() {
    const selector = [
      '.lyric',
      '.lyrics',
      '.lyrics-container',
      '.lyrics-view',
      '.lyric-viewport',
      '.scene-mode',
      '[class*="lyric"]',
      '[class*="scene-mode"]',
      '[class*="Lyrics"]',
      '[class*="lyrics"]',
      '[data-testid*="lyric"]',
      '[data-testid*="lyrics"]',
      '[data-soda-lyrics]',
    ].join(', ');
    const candidates = [...document.querySelectorAll(selector)];
    const visible = candidates
      .filter(element => {
        if (!element || element.closest('.bottom-player')) return false;
        if (element.closest([
          '.soda-plugin-lyrics-stage-surface',
          '.soda-plugin-mineradio-stage',
          '.soda-plugin-mineradio-fullscreen-surface',
          '.soda-plugin-mineradio-background',
          '[data-soda-plugin-visual-fullscreen]',
          '[data-soda-plugin-visual-drawer]',
          '[data-soda-plugin-visual-trigger]',
        ].join(', '))) return false;
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const inViewport = rect.bottom > 0 && rect.right > 0
          && rect.top < window.innerHeight && rect.left < window.innerWidth;
        return rect.width > 240 && rect.height > 40 && inViewport
          && style.display !== 'none' && style.visibility !== 'hidden'
          && hasVisibleLyricsContent(element);
      })
      .sort((left, right) => {
        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        const leftClass = String(left.className || '').toLowerCase();
        const rightClass = String(right.className || '').toLowerCase();
        const leftPriority = leftClass.includes('lyrics') || leftClass.includes('lyric') ? 2 : 1;
        const rightPriority = rightClass.includes('lyrics') || rightClass.includes('lyric') ? 2 : 1;
        if (rightPriority !== leftPriority) return rightPriority - leftPriority;
        return (rightRect.width * rightRect.height) - (leftRect.width * leftRect.height);
      });
    const selected = visible[0];
    const selectedKey = selected ? describeElement(selected) : 'none';
    const diagnosticKey = `${visible.length}:${selectedKey}:${window.innerWidth}x${window.innerHeight}`;
    const now = performance.now();
    if (diagnosticKey !== window.__sodaPluginLyricsDiagnosticKey
      || now - Number(window.__sodaPluginLyricsDiagnosticAt || 0) > 2500) {
      window.__sodaPluginLyricsDiagnosticKey = diagnosticKey;
      window.__sodaPluginLyricsDiagnosticAt = now;
      debugLog('visual-lyrics-host-detect', {
        url: window.location.href,
        bodyClass: document.body?.className || '',
        candidateCount: candidates.length,
        visibleCount: visible.length,
        selected: selected ? {
          element: selectedKey,
          rect: (() => {
            const rect = selected.getBoundingClientRect();
            return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
          })(),
        } : null,
        candidates: visible.slice(0, 8).map(element => describeElement(element)),
      });
    }
    return selected;
  }
