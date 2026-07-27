  async function prepareNativeCache(playable, row) {
    debugLog('native-cache-start', { playable: summarizePlayable(playable), row: describeElement(row), quality: state.quality });
    const playButton = row?.querySelector('.index .play-button, .play-button');
    const expectedTitle = cleanSongText(playable.name);
    const currentBefore = playableFromPlayer(document.querySelector('.bottom-player, [class*="bottom-player"]'));
    const currentTitle = String(currentBefore?.name || '').trim().replace(/\s+/g, ' ');
    if (playButton && currentTitle !== expectedTitle) {
      debugLog('native-play-click', { button: describeElement(playButton) });
      playButton.click();
    } else if (!playButton && row) {
      debugLog('native-play-button-missing', { row: describeElement(row) });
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
    requestNativeCacheResume(playable);
    await delay(2500);
    requestNativeCacheResume(playable);
    debugLog('native-cache-quality-result', {
      trackId: playable.id,
      quality: state.quality,
      selected: false,
      mode: 'metadata-cache-query',
    });
    await delay(1500);
  }

  async function getCoverData(playable) {
    const player = document.querySelector('.bottom-player, [class*="bottom-player"]');
    const image = player?.querySelector('img[src], img[currentSrc]')
      || document.querySelector('img[src][class*="cover"], img[currentSrc][class*="cover"]');
    const source = coverUrl(playable, 1024) || image?.currentSrc || image?.src || '';
    if (!source || source.startsWith('data:image/')) return source;
    try {
      const response = await fetch(source);
      if (!response.ok) return '';
      const buffer = new Uint8Array(await response.arrayBuffer());
      let binary = '';
      for (let offset = 0; offset < buffer.length; offset += 8192) {
        binary += String.fromCharCode(...buffer.subarray(offset, offset + 8192));
      }
      const type = response.headers.get('content-type') || 'image/jpeg';
      return `data:${type};base64,${btoa(binary)}`;
    } catch (error) {
      debugLog('cover-read-error', { message: error?.message || String(error) });
      return '';
    }
  }

  function currentLyricsText() {
    const host = visibleLyricsHost();
    if (!host) return '';
    const nodes = [...host.querySelectorAll('[class*="lyric"], [class*="lyrics"] [class*="line"], [data-testid*="lyric"]')];
    const lines = nodes.map(node => cleanSongText(node.textContent)).filter(Boolean);
    return [...new Set(lines)].join('\n').slice(0, 1024 * 1024);
  }

  function getDownloadApplication() {
    if (!downloadApplication) {
      downloadApplication = createDownloadApplicationService({
        state,
        records: () => downloads,
        setRecords: next => {
          downloads = next;
          saveDownloads();
        },
        update: (...args) => getDownloadController().update(...args),
        render: () => getDownloadController().render(),
        notify: showPluginToast,
        log: debugLog,
        makeJobId,
        cleanText: cleanSongText,
        summarize: summarizePlayable,
        qualityOptions,
        qualityLabels,
        normalizeQuality: normalizeAudioQuality,
        bestAvailableQuality: bestAvailableAudioQuality,
        bridgeReady: () => isLocalBridgeRunning(),
        getLyrics: currentLyricsText,
        getCoverData,
        bridge: createBridgeClient(bridge),
        cache: createNativeCacheGateway(prepareNativeCache),
      });
    }
    return downloadApplication;
  }

  function getDownloadController() {
    if (!downloadController) {
      downloadController = createDownloadController({
        document,
        window,
        getDownloads: () => downloads,
        setDownloads: next => { downloads = next; },
        persistDownloads: saveDownloads,
        downloadEventsUrl,
        downloadPageMarker,
        sidebarSectionMarker,
        sidebarItemMarker,
        downloadListIconUrl,
        coverUrl,
        showPluginToast,
        debugLog,
        openExternalUrl,
        retryRecord: record => startDownload({
          id: record.trackId || '',
          media_type: 'track',
          name: record.title,
          artists: record.artist ? [{ name: record.artist }] : [],
          album: record.album ? { name: record.album } : undefined,
        }),
      });
    }
    return downloadController;
  }

  async function startDownload(playable, row, options) {
    return getDownloadApplication().start(playable, row, options);
  }

  function bindSettingsRows(section) {
    if (section.__sodaPluginRowsBound) return;
    section.__sodaPluginRowsBound = true;
    const bind = (id, handler) => section.querySelector(`[${rowMarker}="${id}"]`)?.addEventListener('click', handler);
    bind('enabled', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        { key: 'enabled', label: '\u5f00\u542f' },
        { key: 'disabled', label: '\u5173\u95ed' },
      ], state.enabled ? 'enabled' : 'disabled', key => {
        state.enabled = key === 'enabled';
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u4e0b\u8f7d\u97f3\u4e50\u5df2${state.enabled ? '\u5f00\u542f' : '\u5173\u95ed'}`, true);
      });
    });
    bind('bridge', event => {
      event.stopPropagation();
      startLocalBridge(section);
    });
    bind('quality', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, qualityOptions(lastPlayable), state.quality, key => {
        state.quality = key;
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u4e0b\u8f7d\u97f3\u8d28\u5df2\u8bbe\u4e3a${qualityLabels[key] || key}`, true);
      });
    });
    bind('format', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, audioFormatOptions(), state.outputFormat, key => {
        state.outputFormat = normalizeAudioFormat(key);
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u8f93\u51fa\u97f3\u9891\u683c\u5f0f\u5df2\u8bbe\u4e3a${audioFormatLabel(state.outputFormat)}`, true);
      });
    });
    bind('directory', event => {
      event.stopPropagation();
      chooseDirectory();
    });
    bind('lyrics', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        { key: 'enabled', label: '\u5f00\u542f' },
        { key: 'disabled', label: '\u5173\u95ed' },
      ], state.lyricsDownload ? 'enabled' : 'disabled', key => {
        state.lyricsDownload = key === 'enabled';
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u6b4c\u8bcd\u6587\u4ef6\u4e0b\u8f7d\u5df2${state.lyricsDownload ? '\u5f00\u542f' : '\u5173\u95ed'}`, true);
      });
    });
    bind('concurrency', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, Array.from({ length: 8 }, (_, index) => ({ key: String(index + 1), label: `${index + 1} \u5e76\u53d1` })), String(state.concurrency), key => {
        state.concurrency = Math.max(1, Math.min(8, Number(key) || 3));
        saveState();
        updateSettingValues(section);
        getDownloadApplication().setConcurrency?.(state.concurrency);
        showPluginToast(`\u4e0b\u8f7d\u5e76\u53d1\u5df2\u8bbe\u4e3a${state.concurrency}`, true);
      });
    });
    bind('batchMode', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        { key: 'highest', label: '\u6bcf\u9996\u6b4c\u6700\u9ad8\u97f3\u8d28 (\u63a8\u8350)' },
        { key: 'specified', label: '\u6307\u5b9a\u97f3\u8d28' },
      ], state.batchMode, key => {
        state.batchMode = key === 'specified' ? 'specified' : 'highest';
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u6279\u91cf\u4e0b\u8f7d\u97f3\u8d28\u5df2\u8bbe\u4e3a${state.batchMode === 'specified' ? '\u6307\u5b9a\u97f3\u8d28' : '\u6bcf\u9996\u6b4c\u6700\u9ad8\u97f3\u8d28'}`, true);
      });
    });
    bind('visual', event => {
      event.stopPropagation();
      openVisualSettings();
    });
    bind('fullscreenBeta', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        { key: 'enabled', label: '\u5f00\u542f (beta)' },
        { key: 'disabled', label: '\u5173\u95ed' },
      ], state.fullscreenBeta ? 'enabled' : 'disabled', key => {
        state.fullscreenBeta = key === 'enabled';
        saveState();
        updateSettingValues(section);
        syncVisualFullscreenButton();
        showPluginToast(`\u5168\u5c4f\u6b4c\u8bcd\u821e\u53f0 (beta)\u5df2${state.fullscreenBeta ? '\u5f00\u542f' : '\u5173\u95ed'}`, true);
      });
    });
    bind('audio', event => {
      event.stopPropagation();
      openAudioDialog();
    });
    bind('devtools', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        { key: 'enabled', label: '\u5f00\u542f' },
        { key: 'disabled', label: '\u5173\u95ed' },
      ], state.devTools ? 'enabled' : 'disabled', key => {
        state.devTools = key === 'enabled';
        if (!state.devTools) devToolsAutoOpenRequested = false;
        saveState();
        updateSettingValues(section);
        debugLog('devtools-toggle', { enabled: state.devTools });
        showPluginToast(`\u5f00\u53d1\u8005\u8c03\u8bd5\u5de5\u5177\u5df2${state.devTools ? '\u5f00\u542f' : '\u5173\u95ed'}`, true);
        if (state.devTools) requestWindowDevTools(true);
      });
    });
  }

  function bindAuthorSettingsRows(section) {
    if (section.__sodaPluginAuthorRowsBound) return;
    section.__sodaPluginAuthorRowsBound = true;
    section.querySelector(`[${rowMarker}="github"]`)?.addEventListener('click', event => {
      event.stopPropagation();
      debugLog('repository-click', { url: repositoryUrl });
      openExternalUrl(repositoryUrl);
    });
    section.querySelector(`[${rowMarker}="sponsor"]`)?.addEventListener('click', event => {
      event.stopPropagation();
      debugLog('sponsor-click', { url: sponsorUrl });
      openExternalUrl(sponsorUrl);
    });
  }
