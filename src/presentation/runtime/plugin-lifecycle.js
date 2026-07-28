  function mountPlugin() {
    document.querySelectorAll('[data-soda-plugin-top-settings]').forEach(node => node.remove());
    getDownloadController().mount();
    const ui = getSettingsUi();
    if (!ui) return;
    let downloadSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="download"]`);
    let playerSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="player"]`);
    let authorSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="author"]`);
    const staleSections = [...ui.menu.querySelectorAll(`[${sectionMarker}]`)].filter(section => (
      section.getAttribute('data-soda-plugin-version') !== version
      || !section.hasAttribute('data-soda-plugin-section')
      || (section.dataset.sodaPluginSection === 'player'
        && section.querySelector('[data-soda-plugin-media]'))
    ));
    staleSections.forEach(section => section.remove());
    if (staleSections.length) visualDrawer = undefined;
    downloadSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="download"]`)
      || createPluginDownloadSection();
    playerSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="player"]`)
      || createPluginPlayerSection();
    authorSection = ui.menu.querySelector(`[${sectionMarker}][data-soda-plugin-section="author"]`)
      || createPluginAuthorSection();
    if (!downloadSection.isConnected) ui.menu.appendChild(downloadSection);
    if (!playerSection.isConnected) ui.menu.appendChild(playerSection);
    if (!authorSection.isConnected) ui.menu.appendChild(authorSection);
    ensurePluginVersionRow(downloadSection);

    const navEntries = [
      ['plugin', '\u63d2\u4ef6', downloadSection],
      ['player', '\u63d2\u4ef6-\u64ad\u653e\u5668', playerSection],
      ['author', '\u63d2\u4ef6-\u5173\u4e8e\u4f5c\u8005', authorSection],
    ];
    navEntries.forEach(([key, label, section]) => {
      let navItem = ui.nav.querySelector(`[${navMarker}][data-soda-plugin-nav-key="${key}"]`);
      if (!navItem || navItem.dataset.sodaPluginNavVersion !== version) {
        navItem?.remove();
        navItem = scopedElement('div', settingScope, 'nav-item');
        navItem.setAttribute(navMarker, '');
        navItem.dataset.sodaPluginNavKey = key;
        navItem.dataset.sodaPluginNavVersion = version;
        navItem.textContent = label;
        navItem.addEventListener('click', () => activatePluginSection(ui, navItem, section));
        ui.nav.appendChild(navItem);
      }
    });
    ui.nav.querySelectorAll(`[${navMarker}]`).forEach(item => {
      if (!item.dataset.sodaPluginNavKey) item.remove();
    });
    bindSettingsRows(downloadSection);
    bindSettingsRows(playerSection);
    bindAuthorSettingsRows(authorSection);
    updateSettingValues(downloadSection);
    updateSettingValues(playerSection);
    if (!bridgeStatusTimer) {
      refreshBridgeStatus(downloadSection);
      bridgeStatusTimer = window.setInterval(() => refreshBridgeStatus(downloadSection), 5000);
    }
    bindNativeNavReset(ui);
  }

  function bindPageHooks() {
    if (boundPageHooks) return;
    boundPageHooks = true;
    document.addEventListener('click', capturePlayable, true);
    bindVisualSelection();
    bindNativeAudioEffectClicks();
    window.setInterval(syncDownloadMenu, 350);
    window.setInterval(syncBatchDownloadControls, 600);
    window.setInterval(syncNativeAudioPluginBanner, 500);
    taskbarController = createTaskbarController({
      document,
      window,
      getNodeRuntime,
      playableFromPlayer,
      getLastPlayable: () => lastPlayable,
      cleanSongText,
      coverUrl,
      describeElement,
      debugLog,
    });
    window.setInterval(() => taskbarController.sync(), 900);
  }

  const styleId = 'soda-plugin-poc-theme';
  async function reloadStyles() {
    try {
      const response = await fetch(`app://resources/soda-plugin-poc.css?reload=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const css = await response.text();
      let style = document.getElementById(styleId);
      if (!style) {
        style = document.createElement('style');
        style.id = styleId;
        document.head.appendChild(style);
      }
      if (style.textContent !== css) style.textContent = css;
    } catch (_) {}
  }

  window.addEventListener('DOMContentLoaded', mountPlugin, { once: true });
  window.addEventListener('load', mountPlugin, { once: true });
  window.setInterval(() => {
    mountPlugin();
    bindPageHooks();
    syncVisualDrawer();
  }, 1000);
  reloadStyles();
  window.setInterval(reloadStyles, 1000);
