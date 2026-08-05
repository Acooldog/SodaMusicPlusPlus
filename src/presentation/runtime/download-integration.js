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
        fallbackQuality: fallbackAudioQuality,
        bridgeReady: () => isLocalBridgeRunning(),
        getLyrics: currentLyricsText,
        getCoverData,
        bridge: createBridgeClient(bridge),
        cache: createNativeCacheGateway(prepareNativeCache),
      });
    }
    return downloadApplication;
  }

  async function runDownloadTool(toolKey) {
    const toolNames = {
      monitor: '\u76d1\u89c6\u4e0b\u8f7d',
      sync: '\u540c\u6b65\u4e0a\u4f20',
      downloadAll: '\u4e0b\u8f7d\u5168\u90e8',
    };
    const label = toolNames[toolKey] || toolKey || '';
    if (!label) {
      showPluginToast('\u672a\u77e5\u7684\u5de5\u5177\u64cd\u4f5c');
      return;
    }
    try {
      const response = await fetch(`${localBridgeUrl}/run-tool`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tool: toolKey }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok === false) {
        throw new Error(result.error || `local bridge error ${response.status}`);
      }
      debugLog('download-tool-launch', { toolKey, script: result.result?.script || '' });
      showPluginToast(`\u5df2\u542f\u52a8\u300c${label}\u300d\u7a97\u53e3`, true);
    } catch (error) {
      const message = error?.name === 'TypeError'
        ? '\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5\u672a\u8fd0\u884c\uff0c\u8bf7\u5148\u5f00\u542f\u6865\u63a5'
        : error?.message || String(error);
      debugLog('download-tool-error', { toolKey, message });
      showPluginToast(message);
    }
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
        runDownloadTool,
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
    const refreshVisualSettings = () => {
      saveVisualSettings();
      updateSettingValues(section);
      applyVisualSettings(visibleLyricsHost());
      syncVisualStage();
      syncVisualLyricsStage();
    };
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
    bind('fallbackStrategy', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        { key: 'highest', label: '\u4e0b\u8f7d\u6700\u9ad8\u97f3\u8d28 (\u63a8\u8350)' },
        { key: 'adaptive', label: '\u81ea\u9002\u5e94' },
      ], state.fallbackStrategy, key => {
        state.fallbackStrategy = key === 'adaptive' ? 'adaptive' : 'highest';
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u97f3\u8d28\u4e0d\u5b58\u5728\u65f6\u5df2\u8bbe\u4e3a${state.fallbackStrategy === 'adaptive' ? '\u81ea\u9002\u5e94' : '\u4e0b\u8f7d\u6700\u9ad8\u97f3\u8d28'}`, true);
      });
    });
    bind('lyricTheme', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        { key: 'particle', label: '\u7c92\u5b50\u6b4c\u8bcd' },
        { key: 'native', label: '\u6c7d\u6c34\u539f\u751f' },
      ], visualSettings.lyricTheme, key => {
        visualSettings.lyricTheme = key;
        refreshVisualSettings();
        showPluginToast(`\u6b4c\u8bcd\u9875\u4e3b\u9898\u5df2\u8bbe\u4e3a${key === 'native' ? '\u6c7d\u6c34\u539f\u751f' : '\u7c92\u5b50\u6b4c\u8bcd'}`, true);
      });
    });
    bind('coverTheme', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        { key: 'particle', label: '\u66f2\u9762\u955c\u7c92\u5b50' },
        { key: 'native', label: '\u6c7d\u6c34\u539f\u751f' },
      ], visualSettings.coverTheme, key => {
        visualSettings.coverTheme = key;
        refreshVisualSettings();
        showPluginToast(`\u6b4c\u8bcd\u9875\u5c01\u9762\u5df2\u8bbe\u4e3a${key === 'native' ? '\u6c7d\u6c34\u539f\u751f' : '\u66f2\u9762\u955c\u7c92\u5b50'}`, true);
      });
    });
    bind('background', event => {
      event.stopPropagation();
      const value = window.prompt('\u80cc\u666f\u89c6\u9891\u8def\u5f84', visualSettings.backgroundPath);
      if (typeof value !== 'string' || !value.trim()) return;
      visualSettings.backgroundPath = value.trim();
      refreshVisualSettings();
      showPluginToast('\u80cc\u666f\u89c6\u9891\u5df2\u66f4\u65b0', true);
    });
    bind('backgroundBlur', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [0, 4, 8, 12, 16, 20, 24, 28, 32].map(value => ({ key: String(value), label: `${value}px` })), String(visualSettings.backgroundBlur), key => {
        visualSettings.backgroundBlur = Number(key);
        refreshVisualSettings();
        showPluginToast(`\u80cc\u666f\u6a21\u7cca\u5ea6\u5df2\u8bbe\u4e3a${key}px`, true);
      });
    });
    bind('lyricFont', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [
        ['MiSans, -apple-system, BlinkMacSystemFont, sans-serif', 'MiSans'],
        ['Arial, sans-serif', 'Arial'],
        ['Georgia, serif', 'Georgia'],
      ].map(([key, label]) => ({ key, label })), visualSettings.lyricFont, key => {
        visualSettings.lyricFont = key;
        refreshVisualSettings();
      });
    });
    bind('lyricColor', event => {
      event.stopPropagation();
      const value = window.prompt('\u6b4c\u8bcd\u989c\u8272\uff08#RRGGBB\uff09', visualSettings.lyricColor);
      if (!/^#[0-9a-f]{6}$/i.test(value || '')) return;
      visualSettings.lyricColor = value;
      refreshVisualSettings();
    });
    bind('lyricSize', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [18, 22, 26, 30, 36, 44, 52, 64, 76, 88, 96].map(value => ({ key: String(value), label: `${value}px` })), String(visualSettings.lyricSize), key => {
        visualSettings.lyricSize = Number(key);
        refreshVisualSettings();
      });
    });
    bind('particleCount', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, [512, 1024, 1536, 2048, 3072, 4096].map(value => ({ key: String(value), label: `${value}` })), String(visualSettings.particleCount), key => {
        visualSettings.particleCount = Number(key);
        refreshVisualSettings();
      });
    });
    bind('rhythmEffect', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, visualRhythmEffects.map(item => ({ key: item.key, label: item.label })), visualSettings.rhythmEffect, key => {
        visualSettings.rhythmEffect = key;
        refreshVisualSettings();
      });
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
