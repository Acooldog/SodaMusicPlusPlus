  function openAudioDialog(source = 'settings') {
    const dialog = createAudioDialog();
    audioSettings.customEnabled = true;
    saveAudioSettings();
    const settingsSection = document.querySelector(`[${sectionMarker}][data-soda-plugin-section="player"]`);
    if (settingsSection) updateSettingValues(settingsSection);
    dialog.hidden = false;
    dialog.classList.add('is-open');
    updateAudioDialogValues();
    try { visualAudioContext?.resume(); } catch (_) {}
    debugLog('custom-audio-dialog-opened', { source });
  }

  function closeAudioDialog() {
    if (!audioDialog) return;
    audioDialog.classList.remove('is-open');
    window.setTimeout(() => {
      if (audioDialog && !audioDialog.classList.contains('is-open')) audioDialog.hidden = true;
    }, 160);
    debugLog('custom-audio-dialog-closed');
  }

  function getSettingsUi() {
    const root = document.querySelector('.setting');
    const content = root?.querySelector('.content') || root;
    const nav = content?.querySelector(':scope > .nav') || content?.querySelector('.nav');
    const menu = content?.querySelector(':scope > .menu') || content?.querySelector('.menu');
    return root && nav && menu ? { root, nav, menu } : null;
  }

  function getSectionScrollTop(menu, section) {
    const menuRect = menu.getBoundingClientRect();
    const sectionRect = section.getBoundingClientRect();
    return Math.max(0, menu.scrollTop + sectionRect.top - menuRect.top);
  }

  function setPluginActive(ui, navItem, active) {
    if (active) {
      ui.root.setAttribute(pluginActiveMarker, '');
      ui.nav.querySelectorAll('.nav-item').forEach(item => {
        if (item !== navItem) item.classList.remove('active');
      });
      navItem.classList.add('active');
    } else {
      ui.root.removeAttribute(pluginActiveMarker);
      navItem.classList.remove('active');
    }
  }

  function activatePluginSection(ui, navItem, section) {
    setPluginActive(ui, navItem, true);
    ui.menu.scrollTo({
      top: getSectionScrollTop(ui.menu, section),
      behavior: 'smooth',
    });
  }

  function bindNativeNavReset(ui) {
    if (ui.nav.__sodaPluginNavBound) return;
    ui.nav.__sodaPluginNavBound = true;
    ui.nav.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest(`[${navMarker}]`)) {
        ui.root.removeAttribute(pluginActiveMarker);
        ui.nav.querySelectorAll(`[${navMarker}]`).forEach(item => item.classList.remove('active'));
      }
    }, true);
  }
