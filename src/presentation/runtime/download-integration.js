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
      });
    }
    return downloadController;
  }

  async function startDownload(playable, row) {
    return getDownloadApplication().start(playable, row);
  }

  function bindSettingsRows(section) {
    if (section.__sodaPluginRowsBound) return;
    section.__sodaPluginRowsBound = true;
    section.querySelector(`[${rowMarker}="enabled"]`).addEventListener('click', event => {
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
    section.querySelector(`[${rowMarker}="bridge"]`).addEventListener('click', event => {
      event.stopPropagation();
      startLocalBridge(section);
    });
    section.querySelector(`[${rowMarker}="quality"]`).addEventListener('click', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, qualityOptions(lastPlayable), state.quality, key => {
        state.quality = key;
        saveState();
        updateSettingValues(section);
        showPluginToast(`\u4e0b\u8f7d\u97f3\u8d28\u5df2\u8bbe\u4e3a${qualityLabels[key] || key}`, true);
      });
    });
    section.querySelector(`[${rowMarker}="directory"]`).addEventListener('click', event => {
      event.stopPropagation();
      chooseDirectory();
    });
    section.querySelector(`[${rowMarker}="audio"]`).addEventListener('click', event => {
      event.stopPropagation();
      openAudioDialog();
    });
    section.querySelector(`[${rowMarker}="devtools"]`)?.addEventListener('click', event => {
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
