  function openAudioDialog() {
    const dialog = createAudioDialog();
    dialog.hidden = false;
    dialog.classList.add('is-open');
    updateAudioDialogValues();
    try { visualAudioContext?.resume(); } catch (_) {}
  }

  function closeAudioDialog() {
    if (!audioDialog) return;
    audioDialog.classList.remove('is-open');
    window.setTimeout(() => {
      if (audioDialog && !audioDialog.classList.contains('is-open')) audioDialog.hidden = true;
    }, 160);
  }

  function isVisibleTopElement(element) {
    if (!element || !element.isConnected) return false;
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && rect.top < 96
      && style.display !== 'none' && style.visibility !== 'hidden';
  }

  function topElementMarker(element) {
    return [
      element?.className,
      element?.getAttribute?.('aria-label'),
      element?.getAttribute?.('title'),
      element?.getAttribute?.('data-testid'),
      element?.textContent,
    ].map(value => String(value || '')).join(' ').toLowerCase();
  }

  function findNativeSettingsTrigger() {
    return [...document.querySelectorAll(
      'button, [role="button"], .button, .icon, [class*="setting"], [class*="gear"], [aria-label*="设置"], [title*="设置"]',
    )]
      .filter(element => !element.hasAttribute(topSettingsMarker) && !element.closest('.setting'))
      .filter(element => /(setting|settings|gear|设置)/i.test(topElementMarker(element)))
      .sort((left, right) => Number(isVisibleTopElement(right)) - Number(isVisibleTopElement(left)))[0];
  }

  function openNativeSettingsFromTop() {
    const nativeTrigger = findNativeSettingsTrigger();
    if (nativeTrigger) {
      nativeTrigger.click();
      debugLog('top-settings-open', { mode: 'native-trigger', trigger: describeElement(nativeTrigger) });
      return;
    }
    const avatar = [...document.querySelectorAll(
      'img, button, [role="button"], [class*="avatar"], [class*="user"], [class*="account"]',
    )].find(element => isVisibleTopElement(element) && /(avatar|user|account|用户|账号)/i.test(topElementMarker(element)));
    avatar?.click();
    window.setTimeout(() => {
      const menuItem = [...document.querySelectorAll('.menu-item, [role="menuitem"], .item')]
        .find(item => /^(设置|设置中心)$/.test(cleanSongText(item.textContent || '')));
      if (menuItem) {
        menuItem.click();
        debugLog('top-settings-open', { mode: 'avatar-menu', item: describeElement(menuItem) });
      } else {
        debugLog('top-settings-open-missing', { avatar: describeElement(avatar) });
      }
    }, 120);
  }

  function ensureTopSettingsButton() {
    if (topSettingsButton?.isConnected) return topSettingsButton;
    topSettingsButton?.remove();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'soda-plugin-top-settings-button';
    button.setAttribute(topSettingsMarker, '');
    button.setAttribute('aria-label', '设置');
    button.title = '设置';
    const icon = document.createElement('img');
    icon.src = visualSettingsIconUrl;
    icon.alt = '';
    icon.setAttribute('aria-hidden', 'true');
    button.appendChild(icon);
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      openNativeSettingsFromTop();
    });

    const anchor = [...document.querySelectorAll(
      'img, button, [role="button"], [class*="avatar"], [class*="user"], [class*="account"]',
    )].find(element => isVisibleTopElement(element)
      && element.getBoundingClientRect().right > window.innerWidth * 0.5
      && /(avatar|user|account|用户|账号)/i.test(topElementMarker(element)));
    const host = anchor?.parentElement;
    if (host && host !== document.body) {
      host.insertBefore(button, anchor);
      button.classList.add('soda-plugin-top-settings-button-inline');
    } else {
      document.body.appendChild(button);
    }
    topSettingsButton = button;
    return button;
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
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest(`[${navMarker}]`)) {
        ui.root.removeAttribute(pluginActiveMarker);
        ui.nav.querySelector(`[${navMarker}]`)?.classList.remove('active');
      }
    }, true);
  }
