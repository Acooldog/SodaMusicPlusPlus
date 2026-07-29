  async function prepareNativeCacheLegacy(playable, row, quality) {
    const startedAt = Date.now();
    debugLog('native-cache-start', { playable: summarizePlayable(playable), row: describeElement(row), quality });
    const playButton = [...(row?.querySelectorAll(
      '.index .play-button, .index [class*="play"], .track [class*="play"], '
      + '[aria-label*="播放"], [title*="播放"], .play-button',
    ) || [])].find(node => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0
        && style.display !== 'none'
        && style.visibility !== 'hidden'
        && !node.matches('[data-soda-plugin-batch-checkbox]');
    });
    const expectedTitle = cleanSongText(playable.name);
    const currentBefore = playableFromPlayer(document.querySelector('.bottom-player, [class*="bottom-player"]'));
    const currentTitle = String(currentBefore?.name || '').trim().replace(/\s+/g, ' ');
    if (playButton && currentTitle !== expectedTitle) {
      debugLog('native-play-click', {
        button: describeElement(playButton),
        expectedTitle,
        currentTitle,
      });
      playButton.click();
    } else if (!playButton && row) {
      debugLog('native-play-row-click', { row: describeElement(row), expectedTitle, currentTitle });
      row.click();
    }
    let playerConfirmed = currentTitle === expectedTitle && Boolean(expectedTitle);
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await delay(500);
      const current = playableFromPlayer(document.querySelector('.bottom-player, [class*="bottom-player"]'));
      const currentTitle = String(current?.name || '').trim().replace(/\s+/g, ' ');
      if (expectedTitle && currentTitle === expectedTitle) {
        playerConfirmed = true;
        debugLog('native-player-confirmed', { attempt: attempt + 1, current: summarizePlayable(current) });
        break;
      }
    }
    if (!playerConfirmed) {
      debugLog('native-player-timeout', {
        expected: summarizePlayable(playable),
        current: summarizePlayable(playableFromPlayer(document.querySelector('.bottom-player, [class*="bottom-player"]'))),
      });
    }
    requestNativeQuality(quality);
    await delay(500);
    requestNativeCacheResume(playable);
    await delay(2500);
    requestNativeCacheResume(playable);
    debugLog('native-cache-quality-result', { trackId: playable.id, quality, selected: true, mode: 'native-player-set-quality' });
    await delay(1500);
    debugLog('native-cache-ready', {
      title: expectedTitle,
      quality,
      elapsedMs: Date.now() - startedAt,
      playerConfirmed,
    });
  }

  async function getCoverData(playable, row) {
    const player = document.querySelector('.bottom-player, [class*="bottom-player"]');
    const expectedTitle = cleanSongText(playable?.name || '');
    const playerTitle = cleanSongText(playableFromPlayer(player)?.name || '');
    const playerMatches = Boolean(expectedTitle && playerTitle && (
      expectedTitle === playerTitle
      || expectedTitle.includes(playerTitle)
      || playerTitle.includes(expectedTitle)
    ));
    const rowImage = row?.querySelector('img[src], img[currentSrc]');
    const playerImage = playerMatches ? player?.querySelector('img[src], img[currentSrc]') : undefined;
    const lyricsCover = visibleLyricsHost() ? visibleCoverElement(visibleLyricsHost()) : undefined;
    const fallbackImage = !row && !playerImage
      ? document.querySelector('img[src][class*="cover"], img[currentSrc][class*="cover"]')
      : undefined;
    const images = [lyricsCover, rowImage, playerImage, fallbackImage].filter(Boolean);
    const imageSources = images.map(image => image.currentSrc || image.src || '').filter(Boolean);
    const playableSource = coverUrl(playable, 1024) || '';
    const sources = [...new Set([playableSource, ...imageSources].filter(Boolean))];
    for (const source of sources) {
      if (source.startsWith('data:image/')) return source;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
          const timeout = controller ? window.setTimeout(() => controller.abort(), 5000) : undefined;
          let response;
          try {
            response = await fetch(source, controller ? { signal: controller.signal } : undefined);
          } finally {
            if (timeout) window.clearTimeout(timeout);
          }
          const contentType = response.headers.get('content-type') || '';
          const isErrorPayload = /^(?:text\/|application\/(?:json|html))/i.test(contentType);
          if (!response.ok || isErrorPayload) {
            debugLog('cover-read-http-error', { source, status: response.status, contentType, attempt: attempt + 1 });
            if (attempt === 0) await delay(250);
            continue;
          }
          const buffer = new Uint8Array(await response.arrayBuffer());
          if (!buffer.length) {
            if (attempt === 0) await delay(250);
            continue;
          }
          let binary = '';
          for (let offset = 0; offset < buffer.length; offset += 8192) {
            binary += String.fromCharCode(...buffer.subarray(offset, offset + 8192));
          }
          const data = `data:${contentType || 'image/jpeg'};base64,${btoa(binary)}`;
          debugLog('cover-source', {
            source,
            from: source === playableSource ? 'playable' : 'row-or-player',
            length: data.length,
            attempt: attempt + 1,
          });
          return data;
        } catch (error) {
          debugLog('cover-read-error', { source, message: error?.message || String(error), attempt: attempt + 1 });
          if (attempt === 0) await delay(250);
        }
      }
    }
    for (const image of images) {
      const imageSource = image.currentSrc || image.src || '';
      if (!image.complete || !image.naturalWidth || !image.naturalHeight) continue;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        const data = canvas.toDataURL('image/jpeg', 0.92);
        debugLog('cover-source', { source: imageSource, from: 'canvas', length: data.length });
        return data;
      } catch (error) {
        debugLog('cover-canvas-read-error', { source: imageSource, message: error?.message || String(error) });
      }
    }
    debugLog('cover-missing', {
      playableSource: Boolean(playableSource),
      rowImage: Boolean(rowImage),
      playerImage: Boolean(playerImage),
      lyricsCover: Boolean(lyricsCover),
      playerMatches,
      expectedTitle,
      playerTitle,
      playable: summarizePlayable(playable),
      row: describeElement(row),
    });
    return '';
  }

  function downloadCoverSource(playable, row) {
    const host = visibleLyricsHost();
    const lyricsCover = host ? visibleCoverElement(host) : undefined;
    const rowImage = row?.querySelector('img[src], img[currentSrc]');
    const player = document.querySelector('.bottom-player, [class*="bottom-player"]');
    const playerImage = player?.querySelector('img[src], img[currentSrc]');
    const source = [lyricsCover, rowImage, playerImage]
      .map(image => image?.currentSrc || image?.src || '')
      .find(value => /^https?:\/\//i.test(value));
    return source || coverUrl(playable, 1024) || '';
  }

  function lyricsTextFromValue(value, seen = new Set(), depth = 0) {
    if (depth > 4 || value === undefined || value === null) return '';
    if (typeof value === 'string') return value.trim();
    if (typeof value !== 'object' || seen.has(value)) return '';
    seen.add(value);
    if (Array.isArray(value)) return value.map(item => lyricsTextFromValue(item, seen, depth + 1)).filter(Boolean).join('\n');
    for (const key of Object.keys(value).filter(key => /lyric|lrc/i.test(key))) {
      const text = lyricsTextFromValue(value[key], seen, depth + 1);
      if (text) return text;
    }
    return '';
  }

  function readLyricsTextSnapshot(playable, row) {
    const direct = lyricsTextFromValue(playable);
    if (direct) return direct.slice(0, 1024 * 1024);
    const requestedTitle = cleanSongText(playable?.name || '');
    const current = playableFromPlayer(document.querySelector('.bottom-player, [class*="bottom-player"]'));
    const currentTitle = cleanSongText(current?.name || '');
    const currentMatches = !row || !requestedTitle || !currentTitle
      || requestedTitle === currentTitle
      || requestedTitle.includes(currentTitle)
      || currentTitle.includes(requestedTitle);
    const hosts = [visibleLyricsHost(), ...document.querySelectorAll('[class*="lyric"], [class*="lyrics"], [data-testid*="lyric"]')]
      .filter(host => {
        if (!host || host.closest('.bottom-player, .soda-plugin-lyrics-stage-surface, .soda-plugin-mineradio-fullscreen-surface')) return false;
        const rect = host.getBoundingClientRect();
        const style = window.getComputedStyle(host);
        return rect.width > 0 && rect.height > 0
          && style.display !== 'none'
          && style.visibility !== 'hidden';
      });
    debugLog('lyrics-read-start', {
      title: requestedTitle,
      currentTitle,
      row: Boolean(row),
      currentMatches,
      hosts: hosts.length,
    });
    const dom = [...new Set(hosts.flatMap(host => [
      ...(host.matches?.('[class*="line"], [data-testid*="line"]') ? [host] : []),
      ...host.querySelectorAll('[class*="lyric"], [class*="lyrics"] [class*="line"], [data-testid*="lyric"], .line'),
    ])
      .map(node => cleanSongText(node.textContent)).filter(Boolean))].join('\n');
    if (dom) return dom.slice(0, 1024 * 1024);
    const nodes = [row, lastRow, lastMoreButton, document.querySelector('.bottom-player, [class*="bottom-player"]')]
      .filter(Boolean);
    if (row) nodes.push(...row.querySelectorAll('button, [role="button"], [data-track-id], [data-playable-id]'));
    for (const node of nodes) {
      try {
        for (const instance of findInstance(node)) {
          const candidate = componentPlayable(node);
          const requestedId = playableIdentity(playable);
          const candidateId = playableIdentity(candidate);
          const requestedTitleKey = cleanSongText(playable?.name || '').toLowerCase().replace(/[\s\u3000()[\]{}（）【】]/g, '');
          const candidateTitleKey = cleanSongText(candidate?.name || '').toLowerCase().replace(/[\s\u3000()[\]{}（）【】]/g, '');
          if (row && requestedId && candidateId && requestedId !== candidateId) continue;
          if (row && requestedTitleKey && candidateTitleKey
            && !requestedTitleKey.includes(candidateTitleKey)
            && !candidateTitleKey.includes(requestedTitleKey)) continue;
          for (const source of [instance?.props, instance?.setupState, instance?.ctx, instance?.data]) {
            const text = lyricsTextFromValue(source);
            if (text) {
              debugLog('lyrics-component-source', {
                title: playable?.name || '',
                trackId: requestedId,
                row: Boolean(row),
                length: text.length,
              });
              return text.slice(0, 1024 * 1024);
            }
          }
        }
      } catch (error) {
        debugLog('lyrics-component-read-error', { message: error?.message || String(error) });
      }
    }
    return '';
  }

  async function currentLyricsText(playable, row) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const text = readLyricsTextSnapshot(playable, row);
      if (text) {
        if (attempt) debugLog('lyrics-read-retry-success', { title: playable?.name || '', attempt: attempt + 1, length: text.length });
        return text;
      }
      if (attempt < 7) await delay(350);
    }
    debugLog('lyrics-read-exhausted', { title: playable?.name || '', row: Boolean(row) });
    return '';
  }

  function chooseLyricsColor() {
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = /^#[0-9a-f]{6}$/i.test(visualSettings.lyricColor) ? visualSettings.lyricColor : '#ffffff';
    picker.style.position = 'fixed';
    picker.style.left = '-10000px';
    picker.style.width = '1px';
    picker.style.height = '1px';
    picker.style.opacity = '0';
    picker.addEventListener('change', () => {
      visualSettings.lyricColor = picker.value;
      saveVisualSettings();
      updateSettingValues(document.querySelector(`[${sectionMarker}][data-soda-plugin-section="player"]`));
      applyVisualSettings(visibleLyricsHost());
      syncVisualLyricsStage();
      debugLog('lyrics-color-changed', { color: picker.value });
    }, { once: true });
    document.body.appendChild(picker);
    picker.click();
    window.setTimeout(() => picker.remove(), 30000);
  }

  async function chooseCustomBackground() {
    try {
      const result = await chooseFileFromRenderer('image/*,video/*');
      if (result.canceled || !result.path) return;
      visualSettings.backgroundPath = result.path;
      saveVisualSettings();
      const section = document.querySelector(`[${sectionMarker}][data-soda-plugin-section="player"]`);
      updateSettingValues(section);
      if (visualDrawer?.backgroundPath) visualDrawer.backgroundPath.value = result.path;
      syncVisualBackground();
      debugLog('custom-background-selected', {
        path: result.path,
        name: result.name || '',
        kind: backgroundMediaKind(result.path),
      });
      debugLog('custom-background-switch-success', { path: result.path });
      showPluginToast('\u81ea\u5b9a\u4e49\u80cc\u666f\u5df2\u66f4\u65b0', true);
    } catch (error) {
      debugLog('custom-background-select-error', { message: error?.message || String(error) });
      showPluginToast(`\u6253\u5f00\u81ea\u5b9a\u4e49\u80cc\u666f\u5931\u8d25\uff1a${error?.message || error}`);
    }
  }
