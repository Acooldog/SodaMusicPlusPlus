(() => {
  const version = '2';
  const sectionMarker = 'data-soda-plugin-poc';
  const navMarker = 'data-soda-plugin-poc-nav';
  const rowMarker = 'data-soda-plugin-row';
  const menuMarker = 'data-soda-plugin-download-menu';
  const pluginActiveMarker = 'data-soda-plugin-active';
  const settingScope = 'data-v-71484893';
  const itemScope = 'data-v-fd51c153';
  const cardScope = 'data-v-3210cc0c';
  const pluginTitle = '\u63d2\u4ef6';
  const storageKey = 'soda-plugin-download-settings-v2';
  const qualityOrder = ['medium', 'higher', 'highest', 'lossless', 'spatial', 'hi_res', 'adapt', 'adapt_lower', 'adapt_lowest'];
  const qualityLabels = {
    medium: '\u6807\u51c6\u97f3\u8d28',
    higher: '\u9ad8\u97f3\u8d28',
    highest: '\u6781\u9ad8\u97f3\u8d28',
    lossless: '\u65e0\u635f\u97f3\u8d28',
    spatial: '\u7a7a\u95f4\u97f3\u9891',
    hi_res: 'Hi-Res\u97f3\u8d28',
    adapt: '\u81ea\u9002\u5e94',
    adapt_lower: '\u81ea\u9002\u5e94\uff08\u4f4e\uff09',
    adapt_lowest: '\u81ea\u9002\u5e94\uff08\u6700\u4f4e\uff09',
  };

  const state = loadState();
  let lastPlayable;
  let lastRow;
  let lastMoreButton;
  let choiceMenu;
  let boundPageHooks = false;

  function loadState() {
    const defaults = { enabled: false, quality: 'highest', directory: 'C:/QiShuiDownload' };
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
      if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return defaults;
      const quality = typeof stored.quality === 'string' && /^[a-z0-9_-]{1,64}$/i.test(stored.quality)
        ? stored.quality
        : defaults.quality;
      const directory = typeof stored.directory === 'string' && stored.directory.trim().length <= 32768
        && stored.directory.trim()
        ? stored.directory.trim()
        : defaults.directory;
      return {
        enabled: stored.enabled === true,
        quality,
        directory,
      };
    } catch (_) {
      return defaults;
    }
  }

  function saveState() {
    localStorage.setItem(storageKey, JSON.stringify({
      enabled: Boolean(state.enabled),
      quality: state.quality,
      directory: state.directory,
    }));
  }

  function delay(milliseconds) {
    return new Promise(resolve => window.setTimeout(resolve, milliseconds));
  }

  function mark(element, attribute) {
    element.setAttribute(attribute, '');
    return element;
  }

  function scopedElement(tag, scope, className) {
    const element = mark(document.createElement(tag), scope);
    element.className = className;
    return element;
  }

  function getSettingsUi() {
    const root = document.querySelector('.setting');
    const nav = root?.querySelector('.nav');
    const menu = root?.querySelector('.menu');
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
      if (!event.target.closest(`[${navMarker}]`)) ui.root.removeAttribute(pluginActiveMarker);
    }, true);
    const observer = new MutationObserver(() => {
      const pluginNav = ui.nav.querySelector(`[${navMarker}]`);
      if (pluginNav && ui.root.hasAttribute(pluginActiveMarker)) {
        ui.nav.querySelectorAll('.nav-item').forEach(item => {
          if (item !== pluginNav) item.classList.remove('active');
        });
        pluginNav.classList.add('active');
      }
    });
    observer.observe(ui.nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  function coverUrl(playable) {
    const info = playable?.cover_url;
    if (!info) return '';
    if (!info.uri) return info.urls?.[0] || '';
    const template = info.template_prefix
      ? `${info.template_prefix}-crop-center:96:96.jpg`
      : 'c5_96x96.jpg';
    return `${info.urls?.[0] || ''}${info.uri}~${template}`;
  }

  function qualityOptions(playable) {
    const keys = new Set(qualityOrder);
    for (const item of playable?.bit_rates || []) {
      if (item?.quality) keys.add(item.quality);
    }
    return [...keys].sort((a, b) => qualityOrder.indexOf(a) - qualityOrder.indexOf(b)).map(key => ({
      key,
      label: qualityLabels[key] || key,
    }));
  }

  function updateMetadata(section) {
    const panel = section.querySelector('[data-soda-plugin-media]');
    if (!panel) return;
    const image = panel.querySelector('[data-soda-plugin-cover]');
    const title = panel.querySelector('[data-soda-plugin-track-title]');
    const artist = panel.querySelector('[data-soda-plugin-artist]');
    const album = panel.querySelector('[data-soda-plugin-album]');
    if (!lastPlayable) {
      panel.hidden = true;
      return;
    }
    const artists = (lastPlayable.artists || []).map(item => item?.name).filter(Boolean).join(' / ');
    panel.hidden = false;
    title.textContent = lastPlayable.name || '\u672a\u77e5\u6b4c\u66f2';
    artist.textContent = artists || '\u672a\u77e5\u6b4c\u624b';
    album.textContent = lastPlayable.album?.name || '\u672a\u77e5\u4e13\u8f91';
    const src = coverUrl(lastPlayable);
    image.hidden = !src;
    if (src && image.src !== src) image.src = src;
  }

  function createRow(id, title, subtitle) {
    const row = scopedElement('div', itemScope, 'setting-menu-item soda-plugin-row');
    row.setAttribute(rowMarker, id);
    const left = scopedElement('div', itemScope, 'left');
    const label = scopedElement('span', itemScope, 'title');
    label.textContent = title;
    const right = scopedElement('div', itemScope, 'right');
    const value = scopedElement('span', itemScope, 'sub-title selectable');
    value.setAttribute(`data-soda-plugin-value-${id}`, '');
    value.textContent = subtitle;
    const chevron = scopedElement('span', itemScope, 'chevron-right soda-plugin-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    chevron.textContent = '>';
    left.appendChild(label);
    right.append(value, chevron);
    row.append(left, right);
    return row;
  }

  function createPluginSection() {
    const section = scopedElement('div', settingScope, 'menu-item');
    section.setAttribute(sectionMarker, '');
    section.setAttribute('data-soda-plugin-version', version);
    const title = scopedElement('span', settingScope, 'title');
    title.textContent = pluginTitle;

    const media = document.createElement('div');
    media.className = 'soda-plugin-media-card';
    media.setAttribute('data-soda-plugin-media', '');
    media.hidden = true;
    const image = document.createElement('img');
    image.setAttribute('data-soda-plugin-cover', '');
    image.alt = '';
    const info = document.createElement('div');
    info.className = 'soda-plugin-media-info';
    const trackTitle = document.createElement('div');
    trackTitle.className = 'soda-plugin-media-title';
    trackTitle.setAttribute('data-soda-plugin-track-title', '');
    const artist = document.createElement('div');
    artist.className = 'soda-plugin-media-secondary';
    artist.setAttribute('data-soda-plugin-artist', '');
    const album = document.createElement('div');
    album.className = 'soda-plugin-media-secondary';
    album.setAttribute('data-soda-plugin-album', '');
    info.append(trackTitle, artist, album);
    media.append(image, info);

    const card = mark(document.createElement('div'), cardScope);
    card.className = 'card soda-plugin-settings-card';
    card.append(
      createRow('enabled', '\u4e0b\u8f7d\u97f3\u4e50', state.enabled ? '\u5f00\u542f' : '\u5173\u95ed'),
      createRow('quality', '\u9009\u62e9\u4e0b\u8f7d\u97f3\u8d28', qualityLabels[state.quality] || state.quality),
      createRow('directory', '\u8bbe\u7f6e\u4e0b\u8f7d\u76ee\u5f55', state.directory),
    );
    section.append(title, media, card);
    return section;
  }

  function updateSettingValues(section) {
    const enabled = section.querySelector('[data-soda-plugin-value-enabled]');
    const quality = section.querySelector('[data-soda-plugin-value-quality]');
    const directory = section.querySelector('[data-soda-plugin-value-directory]');
    if (enabled) enabled.textContent = state.enabled ? '\u5f00\u542f' : '\u5173\u95ed';
    if (quality) quality.textContent = qualityLabels[state.quality] || state.quality;
    if (directory) directory.textContent = state.directory;
  }

  function closeChoiceMenu() {
    if (choiceMenu) choiceMenu.remove();
    choiceMenu = undefined;
    document.removeEventListener('click', closeChoiceOnOutside, true);
    document.removeEventListener('keydown', closeChoiceOnEscape, true);
  }

  function closeChoiceOnOutside(event) {
    if (choiceMenu && !choiceMenu.contains(event.target)) closeChoiceMenu();
  }

  function closeChoiceOnEscape(event) {
    if (event.key === 'Escape') closeChoiceMenu();
  }

  function openChoiceMenu(anchor, options, selected, onSelect) {
    closeChoiceMenu();
    const menu = document.createElement('div');
    menu.className = 'menu soda-plugin-choice-menu';
    menu.setAttribute('data-soda-plugin-choice-menu', '');
    for (const option of options) {
      const item = document.createElement('div');
      item.className = 'menu-item soda-plugin-choice-item';
      item.textContent = option.label;
      if (option.key === selected) {
        item.classList.add('selected');
        item.setAttribute('data-soda-plugin-selected', '');
        const check = document.createElement('span');
        check.className = 'soda-plugin-menu-check';
        check.textContent = '\u2713';
        item.appendChild(check);
      }
      item.addEventListener('click', event => {
        event.stopPropagation();
        onSelect(option.key);
        closeChoiceMenu();
      });
      menu.appendChild(item);
    }
    document.body.appendChild(menu);
    const rect = anchor.getBoundingClientRect();
    const width = Math.max(220, rect.width + 40);
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(8, rect.right - width)}px`;
    menu.style.top = `${Math.min(window.innerHeight - 12, rect.bottom + 8)}px`;
    if (rect.bottom + menu.offsetHeight > window.innerHeight - 12) {
      menu.style.top = `${Math.max(12, rect.top - menu.offsetHeight - 8)}px`;
    }
    choiceMenu = menu;
    window.setTimeout(() => {
      document.addEventListener('click', closeChoiceOnOutside, true);
      document.addEventListener('keydown', closeChoiceOnEscape, true);
    }, 0);
  }

  async function chooseDirectory() {
    try {
      const result = await bridge(`choose-directory?defaultPath=${encodeURIComponent(state.directory)}`);
      if (!result.canceled && result.path) {
        state.directory = result.path;
        saveState();
        const section = document.querySelector(`[${sectionMarker}]`);
        if (section) updateSettingValues(section);
      }
    } catch (error) {
      showPluginToast(`\u6253\u5f00\u76ee\u5f55\u9009\u62e9\u5931\u8d25\uff1a${error.message}`);
    }
  }

  function bridge(pathname, body) {
    const options = body === undefined ? {} : {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    };
    return fetch(`soda-plugin://${pathname}`, options).then(async response => {
      const result = await response.json();
      if (!response.ok || result.ok === false) throw new Error(result.error || `bridge error ${response.status}`);
      return result.result || result;
    });
  }

  function showPluginToast(message, success = false) {
    const old = document.querySelector('[data-soda-plugin-toast]');
    if (old) old.remove();
    const container = document.createElement('div');
    container.className = 'toast-container';
    container.setAttribute('data-soda-plugin-toast', '');
    const toast = document.createElement('div');
    toast.className = 'toast';
    if (success) {
      const icon = document.createElement('div');
      icon.className = 'toast-icon soda-plugin-toast-icon';
      icon.textContent = '\u2713';
      toast.appendChild(icon);
    }
    const text = document.createElement('div');
    text.className = 'toast-text';
    text.textContent = message;
    toast.appendChild(text);
    container.appendChild(toast);
    document.body.appendChild(container);
    window.setTimeout(() => container.remove(), 4000);
  }

  function findInstance(element) {
    let cursor = element;
    const seen = new Set();
    while (cursor) {
      let instance = cursor.__vueParentComponent;
      while (instance && !seen.has(instance)) {
        seen.add(instance);
        yieldInstance.instances.push(instance);
        instance = instance.parent;
      }
      cursor = cursor.parentElement;
    }
    return yieldInstance.instances;
  }

  const yieldInstance = { instances: [] };
  function componentProp(element, key) {
    yieldInstance.instances = [];
    for (const instance of findInstance(element)) {
      if (instance.props && instance.props[key] !== undefined) return instance.props[key];
      if (instance.setupState && instance.setupState[key] !== undefined) return instance.setupState[key];
    }
    return undefined;
  }

  function componentPlayable(element) {
    yieldInstance.instances = [];
    for (const instance of findInstance(element)) {
      const candidates = [instance.props, instance.setupState, instance.ctx];
      for (const candidate of candidates) {
        if (candidate?.playable && typeof candidate.playable === 'object') return candidate.playable;
      }
    }
    return undefined;
  }

  function capturePlayable(event) {
    const target = event.target instanceof Element ? event.target : null;
    const button = target?.closest('.button.icon');
    if (!button || componentProp(button, 'icon') !== 'three-points') return;
    const playable = componentPlayable(button);
    if (!playable) return;
    lastPlayable = playable;
    lastMoreButton = button;
    lastRow = button.closest('.row');
    const section = document.querySelector(`[${sectionMarker}]`);
    if (section) updateMetadata(section);
    window.setTimeout(syncDownloadMenu, 0);
  }

  function syncDownloadMenu() {
    const existingItems = [...document.querySelectorAll(`[${menuMarker}]`)];
    if (!state.enabled) {
      existingItems.forEach(item => item.remove());
      return;
    }
    const nativeMenu = [...document.querySelectorAll('.popper-container .menu')].find(menu => {
      return menu.textContent.includes('\u590d\u5236\u66f2\u540d') && !menu.hasAttribute(menuMarker);
    });
    if (!nativeMenu || !lastPlayable) return;
    if (nativeMenu.querySelector(`[${menuMarker}]`)) return;
    const item = document.createElement('div');
    item.className = 'menu-item soda-plugin-download-item';
    item.setAttribute(menuMarker, '');
    item.textContent = '\u4e0b\u8f7d\u97f3\u4e50';
    item.addEventListener('click', () => {
      window.setTimeout(() => startDownload(lastPlayable, lastRow), 0);
    });
    const copyItem = [...nativeMenu.querySelectorAll('.menu-item')].find(node => node.textContent.trim() === '\u590d\u5236\u66f2\u540d');
    if (copyItem) copyItem.insertAdjacentElement('afterend', item);
    else nativeMenu.appendChild(item);
  }

  async function selectNativeQuality(quality) {
    const qualityButton = document.querySelector('.quality-select-button-wrapper');
    if (!qualityButton) return false;
    if (!document.querySelector('.quality-list')) qualityButton.click();
    await delay(250);
    const labels = qualityOptions(lastPlayable).find(item => item.key === quality);
    const wanted = labels?.label || quality;
    const item = [...document.querySelectorAll('.quality-list > div')].find(node => {
      const text = node.textContent || '';
      return text.includes(wanted) || text.toLowerCase().includes(quality.toLowerCase());
    });
    if (!item) return false;
    item.click();
    return true;
  }

  async function startDownload(playable, row) {
    if (!playable || state.downloading) return;
    state.downloading = true;
    const title = playable.name || '\u672a\u77e5\u6b4c\u66f2';
    showPluginToast(`\u6b63\u5728\u7f13\u5b58\uff1a${title}`);
    try {
      if (row && !row.classList.contains('active')) {
        row.querySelector('.index .play-button, .play-button')?.click();
      }
      await delay(700);
      const qualitySelected = await selectNativeQuality(state.quality);
      if (!qualitySelected) {
        throw new Error('\u672a\u627e\u5230\u539f\u751f\u97f3\u8d28\u9009\u62e9\u5668\uff0c\u672a\u5f00\u59cb\u6062\u590d');
      }
      await delay(500);
      const result = await bridge('restore', {
        trackId: playable.id,
        quality: state.quality,
        outputDir: state.directory,
        title: playable.name || '',
        artist: (playable.artists || []).map(item => item?.name).filter(Boolean).join(' / '),
        album: playable.album?.name || '',
      });
      showPluginToast(`\u4e0b\u8f7d\u5b8c\u6210\uff1a${result.output || title}`, true);
    } catch (error) {
      showPluginToast(`\u4e0b\u8f7d\u5931\u8d25\uff1a${error.message}`);
    } finally {
      state.downloading = false;
    }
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
      });
    });
    section.querySelector(`[${rowMarker}="quality"]`).addEventListener('click', event => {
      event.stopPropagation();
      openChoiceMenu(event.currentTarget, qualityOptions(lastPlayable), state.quality, key => {
        state.quality = key;
        saveState();
        updateSettingValues(section);
      });
    });
    section.querySelector(`[${rowMarker}="directory"]`).addEventListener('click', event => {
      event.stopPropagation();
      chooseDirectory();
    });
  }

  function mountPlugin() {
    const ui = getSettingsUi();
    if (!ui) return;
    let section = ui.menu.querySelector(`[${sectionMarker}]`);
    if (section && section.getAttribute('data-soda-plugin-version') !== version) {
      section.remove();
      section = null;
    }
    if (!section) {
      section = createPluginSection();
      ui.menu.appendChild(section);
    }
    let navItem = ui.nav.querySelector(`[${navMarker}]`);
    if (!navItem) {
      navItem = scopedElement('div', settingScope, 'nav-item');
      navItem.setAttribute(navMarker, '');
      navItem.textContent = pluginTitle;
      navItem.addEventListener('click', () => activatePluginSection(ui, navItem, section));
      ui.nav.appendChild(navItem);
    }
    bindSettingsRows(section);
    updateSettingValues(section);
    updateMetadata(section);
    bindNativeNavReset(ui);
  }

  function bindPageHooks() {
    if (boundPageHooks) return;
    boundPageHooks = true;
    document.addEventListener('click', capturePlayable, true);
    window.setInterval(syncDownloadMenu, 350);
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
  }, 1000);
  reloadStyles();
  window.setInterval(reloadStyles, 1000);
})();
