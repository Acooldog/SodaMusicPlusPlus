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
        availableQualityKeys: availableAudioQualityKeys,
        qualityLabels,
        normalizeQuality: normalizeAudioQuality,
        qualityFallbackChain,
        bestAvailableQuality: bestAvailableAudioQuality,
        fallbackQuality: fallbackAudioQuality,
        bridgeReady: () => isLocalBridgeRunning(),
        getLyrics: currentLyricsText,
        getCoverData,
        getCoverUrl: downloadCoverSource,
        coverUrl,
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
        onPageOpen: () => scheduleDownloadPageVisualSync(),
        onPageClose: () => scheduleDownloadPageVisualSync(),
        pauseDownloads: () => getDownloadApplication().pause(),
        resumeDownloads: () => getDownloadApplication().resume(),
        isDownloadPaused: () => getDownloadApplication().isPaused(),
        cancelQueuedDownloads: () => getDownloadApplication().cancelQueued(),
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

  function scheduleDownloadPageVisualSync() {
    window.requestAnimationFrame(() => {
      syncVisualStage();
      syncVisualLyricsStage();
      syncVisualFullscreenButton();
    });
    window.setTimeout(() => {
      syncVisualStage();
      syncVisualLyricsStage();
      syncVisualFullscreenButton();
    }, 140);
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
        syncBatchDownloadControls();
        showPluginToast(`\u4e0b\u8f7d\u97f3\u4e50\u5df2${state.enabled ? '\u5f00\u542f' : '\u5173\u95ed'}`, true);
      });
    });
    bind('bridge', event => {
      event.stopPropagation();
      startLocalBridge(section);
    });
    bind('quality', event => {
      event.stopPropagation();
      const options = [{ key: 'dom', label: 'DOM \u81ea\u9002\u5e94\u6a21\u5f0f' }, ...qualityOptions(lastPlayable)];
      const selected = state.qualityMode === 'dom' ? 'dom' : state.quality;
      openChoiceMenu(event.currentTarget, options, selected, key => {
        state.qualityMode = key === 'dom' ? 'dom' : 'specified';
        if (key !== 'dom') state.quality = key;
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u4e0b\u8f7d\u97f3\u8d28\u5df2\u8bbe\u4e3a${key === 'dom' ? 'DOM \u81ea\u9002\u5e94\u6a21\u5f0f' : (qualityLabels[key] || key)}`, true);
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
    bind('batchQuality', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, qualityOptions(), state.batchQuality, key => {
        state.batchQuality = key;
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u6279\u91cf\u4e0b\u8f7d\u6307\u5b9a\u97f3\u8d28\u5df2\u8bbe\u4e3a${qualityLabels[key] || key}`, true);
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
        visualSettings.coverTheme = key;
        visualSettings.themeLinkVersion = 1;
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
        visualSettings.lyricTheme = key;
        visualSettings.themeLinkVersion = 1;
        refreshVisualSettings();
        showPluginToast(`\u6b4c\u8bcd\u9875\u5c01\u9762\u5df2\u8bbe\u4e3a${key === 'native' ? '\u6c7d\u6c34\u539f\u751f' : '\u66f2\u9762\u955c\u7c92\u5b50'}`, true);
      });
    });
    bind('background', event => {
      event.stopPropagation();
      chooseCustomBackground();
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
      chooseLyricsColor();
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
