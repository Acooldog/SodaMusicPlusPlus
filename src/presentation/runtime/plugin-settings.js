  function coverUrl(playable, requestedSize = 96) {
    const info = playable?.cover_url;
    if (!info) return '';
    if (!info.uri) return info.urls?.[0] || '';
    const size = Math.max(96, Math.min(1024, Number(requestedSize) || 96));
    const template = info.template_prefix
      ? `${info.template_prefix}-crop-center:${size}:${size}.jpg`
      : `c5_${size}x${size}.jpg`;
    return `${info.urls?.[0] || ''}${info.uri}~${template}`;
  }

  function qualityOptions(playable) {
    const available = [...new Set((playable?.bit_rates || [])
      .map(item => item?.quality === 'hi_res' ? 'lossless' : item?.quality)
      .filter(key => qualityLabels[key]))];
    const keys = new Set(available.length ? available : qualityOrder);
    for (const key of keys) {
      if (!qualityLabels[key]) keys.delete(key);
    }
    return [...keys].sort((a, b) => qualityOrder.indexOf(a) - qualityOrder.indexOf(b)).map(key => ({
      key,
      label: qualityLabels[key] || key,
    }));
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
    chevron.appendChild(createNativeChevron());
    left.appendChild(label);
    right.append(value, chevron);
    row.append(left, right);
    return row;
  }

  function createPluginSection() {
    const section = scopedElement('div', settingScope, 'menu-item');
    section.setAttribute(sectionMarker, '');
    section.setAttribute('data-soda-plugin-section', 'player');
    section.setAttribute('data-soda-plugin-version', version);
    const title = scopedElement('span', settingScope, 'title');
    title.textContent = '\u64ad\u653e\u5668';

    const card = mark(document.createElement('div'), cardScope);
    card.className = 'card soda-plugin-settings-card';
    card.append(
      createRow('enabled', '\u4e0b\u8f7d\u97f3\u4e50', state.enabled ? '\u5f00\u542f' : '\u5173\u95ed'),
      createRow('bridge', '\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5', bridgeStatusLabel()),
      createRow('quality', '\u9009\u62e9\u4e0b\u8f7d\u97f3\u8d28', qualityLabels[state.quality] || state.quality),
      createRow('directory', '\u8bbe\u7f6e\u4e0b\u8f7d\u76ee\u5f55', state.directory),
      createRow('audio', '\u81ea\u5b9a\u4e49\u97f3\u6548', audioSettings.customEnabled ? '\u5df2\u542f\u7528' : '\u672a\u542f\u7528'),
      createRow('devtools', '\u5f00\u53d1\u8005\u8c03\u8bd5\u5de5\u5177', state.devTools ? '\u5f00\u542f' : '\u5173\u95ed'),
    );
    const visualSettingsSection = createVisualDrawer();
    section.append(title, card, visualSettingsSection.panel);
    return section;
  }

  function createPluginAuthorSection() {
    const section = scopedElement('div', settingScope, 'menu-item');
    section.setAttribute(sectionMarker, '');
    section.setAttribute('data-soda-plugin-section', 'author');
    section.setAttribute('data-soda-plugin-version', version);
    const title = scopedElement('span', settingScope, 'title');
    title.textContent = '\u5173\u4e8e\u63d2\u4ef6\u4f5c\u8005';
    const card = mark(document.createElement('div'), cardScope);
    card.className = 'card soda-plugin-settings-card';
    card.append(
      createRow('github', 'GitHub\u5f00\u6e90\u4ed3\u5e93', 'Acooldog/QiShuiMusicPlugins'),
      createRow('sponsor', '\u8d5e\u52a9\u4f5c\u8005', '\u7231\u53d1\u7535'),
    );
    section.append(title, card);
    return section;
  }

  function updateSettingValues(section) {
    const enabled = section.querySelector('[data-soda-plugin-value-enabled]');
    const bridge = section.querySelector('[data-soda-plugin-value-bridge]');
    const quality = section.querySelector('[data-soda-plugin-value-quality]');
    const directory = section.querySelector('[data-soda-plugin-value-directory]');
    const audio = section.querySelector('[data-soda-plugin-value-audio]');
    const devtools = section.querySelector('[data-soda-plugin-value-devtools]');
    if (enabled) enabled.textContent = state.enabled ? '\u5f00\u542f' : '\u5173\u95ed';
    if (bridge) bridge.textContent = bridgeStatusLabel();
    if (quality) quality.textContent = qualityLabels[state.quality] || state.quality;
    if (directory) directory.textContent = state.directory;
    if (audio) audio.textContent = audioSettings.customEnabled ? '\u5df2\u542f\u7528' : '\u672a\u542f\u7528';
    if (devtools) devtools.textContent = state.devTools ? '\u5f00\u542f' : '\u5173\u95ed';
  }

  function closeChoiceMenu() {
    const menu = choiceMenu;
    choiceMenu = undefined;
    choiceAnchor = undefined;
    document.removeEventListener('click', closeChoiceOnOutside, true);
    document.removeEventListener('keydown', closeChoiceOnEscape, true);
    if (menu) {
      menu.classList.add('is-leaving');
      window.setTimeout(() => menu.remove(), 100);
    }
  }

  function closeChoiceOnOutside(event) {
    if (choiceMenu && !choiceMenu.contains(event.target)) closeChoiceMenu();
  }

  function closeChoiceOnEscape(event) {
    if (event.key === 'Escape') closeChoiceMenu();
  }

  function openChoiceMenu(anchor, options, selected, onSelect) {
    if (choiceMenu && choiceAnchor === anchor) {
      closeChoiceMenu();
      return;
    }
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
    const width = Math.min(350, Math.max(200, window.innerWidth - 24));
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(8, rect.right - width)}px`;
    menu.style.top = `${Math.min(window.innerHeight - 12, rect.bottom + 8)}px`;
    if (rect.bottom + menu.offsetHeight > window.innerHeight - 12) {
      menu.style.top = `${Math.max(12, rect.top - menu.offsetHeight - 8)}px`;
    }
    choiceMenu = menu;
    choiceAnchor = anchor;
    window.setTimeout(() => {
      document.addEventListener('click', closeChoiceOnOutside, true);
      document.addEventListener('keydown', closeChoiceOnEscape, true);
    }, 0);
  }
