  function coverUrl(playable, requestedSize = 96) {
    const info = playable?.cover_url;
    if (!info) return '';
    if (typeof info === 'string') return info;
    if (info.url) return String(info.url);
    if (!info.uri) return info.urls?.[0] || '';
    const size = Math.max(96, Math.min(1024, Number(requestedSize) || 96));
    const template = info.template_prefix
      ? `${info.template_prefix}-crop-center:${size}:${size}.jpg`
      : `c5_${size}x${size}.jpg`;
    return `${info.urls?.[0] || ''}${info.uri}~${template}`;
  }

  function qualityOptions(playable) {
    return audioQualityOptions(playable);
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

  function createPluginDownloadSection() {
    const section = scopedElement('div', settingScope, 'menu-item');
    section.setAttribute(sectionMarker, '');
    section.setAttribute('data-soda-plugin-section', 'download');
    section.setAttribute('data-soda-plugin-version', version);
    const title = scopedElement('span', settingScope, 'title');
    title.textContent = '\u4e0b\u8f7d';

    const card = mark(document.createElement('div'), cardScope);
    card.className = 'card soda-plugin-settings-card';
    card.append(
      createRow('enabled', '\u4e0b\u8f7d\u97f3\u4e50', state.enabled ? '\u5f00\u542f' : '\u5173\u95ed'),
      createRow('bridge', '\u4e0b\u8f7d\u5fc5\u8981\u6865\u63a5', bridgeStatusLabel()),
      createRow('quality', '\u9009\u62e9\u4e0b\u8f7d\u97f3\u8d28', state.qualityMode === 'dom' ? 'DOM \u81ea\u9002\u5e94\u6a21\u5f0f' : (qualityLabels[state.quality] || state.quality)),
      createRow('format', '\u6307\u5b9a\u8f93\u51fa\u97f3\u9891\u683c\u5f0f', audioFormatLabel(state.outputFormat)),
      createRow('directory', '\u8bbe\u7f6e\u4e0b\u8f7d\u76ee\u5f55', state.directory),
      createRow('lyrics', '\u662f\u5426\u5f00\u542f\u6b4c\u8bcd\u6587\u4ef6\u4e0b\u8f7d', state.lyricsDownload ? '\u5f00\u542f' : '\u5173\u95ed'),
      createRow('concurrency', '\u4e0b\u8f7d\u5e76\u53d1\u6570', `${state.concurrency}`),
      createRow('batchMode', '\u6279\u91cf\u4e0b\u8f7d\u97f3\u8d28', state.batchMode === 'specified' ? '\u6307\u5b9a\u97f3\u8d28' : '\u6bcf\u9996\u6b4c\u6700\u9ad8\u97f3\u8d28 (\u63a8\u8350)'),
      createRow('batchQuality', '\u6279\u91cf\u4e0b\u8f7d\u6307\u5b9a\u97f3\u8d28', qualityLabels[state.batchQuality] || state.batchQuality),
      createRow('fallbackStrategy', '\u6307\u5b9a\u97f3\u8d28\u4e0d\u5b58\u5728\u65f6', state.fallbackStrategy === 'adaptive' ? '\u81ea\u9002\u5e94' : '\u4e0b\u8f7d\u6700\u9ad8\u97f3\u8d28 (\u63a8\u8350)'),
    );
    section.append(title, card);
    return section;
  }

  function createPluginVersionSection() {
    const section = scopedElement('div', settingScope, 'menu-item');
    section.setAttribute(sectionMarker, '');
    section.setAttribute('data-soda-plugin-section', 'version');
    section.setAttribute('data-soda-plugin-version', version);
    const title = scopedElement('span', settingScope, 'title');
    title.textContent = '\u7248\u672c\u53f7';
    const card = mark(document.createElement('div'), cardScope);
    card.className = 'card soda-plugin-settings-card';
    card.append(createRow('version', '\u63d2\u4ef6\u7248\u672c\u53f7', version));
    section.append(title, card);
    return section;
  }

  function createPluginPlayerSection() {
    const section = scopedElement('div', settingScope, 'menu-item');
    section.setAttribute(sectionMarker, '');
    section.setAttribute('data-soda-plugin-section', 'player');
    section.setAttribute('data-soda-plugin-version', version);
    const title = scopedElement('span', settingScope, 'title');
    title.textContent = '\u64ad\u653e\u5668';
    const card = mark(document.createElement('div'), cardScope);
    card.className = 'card soda-plugin-settings-card';
    card.append(
      createRow('lyricTheme', '\u6b4c\u8bcd\u9875\u4e3b\u9898', visualSettings.lyricTheme === 'native' ? '\u6c7d\u6c34\u539f\u751f' : '\u7c92\u5b50\u6b4c\u8bcd'),
      createRow('coverTheme', '\u6b4c\u8bcd\u9875\u5c01\u9762\u4e3b\u9898', visualSettings.coverTheme === 'native' ? '\u6c7d\u6c34\u539f\u751f' : '\u66f2\u9762\u955c\u7c92\u5b50'),
      createRow('background', '\u81ea\u5b9a\u4e49\u80cc\u666f', visualSettings.backgroundPath),
      createRow('backgroundBlur', '\u81ea\u5b9a\u4e49\u80cc\u666f\u6a21\u7cca\u5ea6', `${visualSettings.backgroundBlur}px`),
      createRow('lyricFont', '\u6b4c\u8bcd\u5b57\u4f53', visualSettings.lyricFont.split(',')[0]),
      createRow('lyricColor', '\u6b4c\u8bcd\u989c\u8272', visualSettings.lyricColor),
      createRow('lyricSize', '\u6b4c\u8bcd\u5927\u5c0f', `${visualSettings.lyricSize}px`),
      createRow('particleCount', '\u7c92\u5b50\u6570\u91cf', `${visualSettings.particleCount}`),
      createRow('rhythmEffect', '\u7c92\u5b50\u5f8b\u52a8', visualRhythmEffects.find(item => item.key === visualSettings.rhythmEffect)?.label || visualSettings.rhythmEffect),
      createRow('fullscreenBeta', '\u5168\u5c4f\u6b4c\u8bcd\u821e\u53f0 (beta)', state.fullscreenBeta ? '\u5f00\u542f' : '\u5173\u95ed'),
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
    const format = section.querySelector('[data-soda-plugin-value-format]');
    const directory = section.querySelector('[data-soda-plugin-value-directory]');
    const lyrics = section.querySelector('[data-soda-plugin-value-lyrics]');
    const visual = section.querySelector('[data-soda-plugin-value-visual]');
    const fullscreenBeta = section.querySelector('[data-soda-plugin-value-fullscreenBeta]');
    const audio = section.querySelector('[data-soda-plugin-value-audio]');
    const devtools = section.querySelector('[data-soda-plugin-value-devtools]');
    const concurrency = section.querySelector('[data-soda-plugin-value-concurrency]');
    const batchMode = section.querySelector('[data-soda-plugin-value-batchMode]');
    const batchQuality = section.querySelector('[data-soda-plugin-value-batchQuality]');
    const fallbackStrategy = section.querySelector('[data-soda-plugin-value-fallbackStrategy]');
    const versionValue = section.querySelector('[data-soda-plugin-value-version]');
    const lyricTheme = section.querySelector('[data-soda-plugin-value-lyricTheme]');
    const coverTheme = section.querySelector('[data-soda-plugin-value-coverTheme]');
    const background = section.querySelector('[data-soda-plugin-value-background]');
    const backgroundBlur = section.querySelector('[data-soda-plugin-value-backgroundBlur]');
    const lyricFont = section.querySelector('[data-soda-plugin-value-lyricFont]');
    const lyricColor = section.querySelector('[data-soda-plugin-value-lyricColor]');
    const lyricSize = section.querySelector('[data-soda-plugin-value-lyricSize]');
    const particleCount = section.querySelector('[data-soda-plugin-value-particleCount]');
    const rhythmEffect = section.querySelector('[data-soda-plugin-value-rhythmEffect]');
    if (enabled) enabled.textContent = state.enabled ? '\u5f00\u542f' : '\u5173\u95ed';
    if (bridge) bridge.textContent = bridgeStatusLabel();
    if (quality) quality.textContent = state.qualityMode === 'dom' ? 'DOM \u81ea\u9002\u5e94\u6a21\u5f0f' : (qualityLabels[state.quality] || state.quality);
    if (format) format.textContent = audioFormatLabel(state.outputFormat);
    if (directory) directory.textContent = state.directory;
    if (lyrics) lyrics.textContent = state.lyricsDownload ? '\u5f00\u542f' : '\u5173\u95ed';
    if (concurrency) concurrency.textContent = `${state.concurrency}`;
    if (batchMode) batchMode.textContent = state.batchMode === 'specified' ? '\u6307\u5b9a\u97f3\u8d28' : '\u6bcf\u9996\u6b4c\u6700\u9ad8\u97f3\u8d28 (\u63a8\u8350)';
    if (batchQuality) batchQuality.textContent = qualityLabels[state.batchQuality] || state.batchQuality;
    if (fallbackStrategy) fallbackStrategy.textContent = state.fallbackStrategy === 'adaptive' ? '\u81ea\u9002\u5e94' : '\u4e0b\u8f7d\u6700\u9ad8\u97f3\u8d28 (\u63a8\u8350)';
    if (versionValue) versionValue.textContent = version;
    if (lyricTheme) lyricTheme.textContent = visualSettings.lyricTheme === 'native' ? '\u6c7d\u6c34\u539f\u751f' : '\u7c92\u5b50\u6b4c\u8bcd';
    if (coverTheme) coverTheme.textContent = visualSettings.coverTheme === 'native' ? '\u6c7d\u6c34\u539f\u751f' : '\u66f2\u9762\u955c\u7c92\u5b50';
    if (background) background.textContent = visualSettings.backgroundPath;
    if (backgroundBlur) backgroundBlur.textContent = `${visualSettings.backgroundBlur}px`;
    if (lyricFont) lyricFont.textContent = visualSettings.lyricFont.split(',')[0];
    if (lyricColor) lyricColor.textContent = visualSettings.lyricColor;
    if (lyricSize) lyricSize.textContent = `${visualSettings.lyricSize}px`;
    if (particleCount) particleCount.textContent = `${visualSettings.particleCount}`;
    if (rhythmEffect) rhythmEffect.textContent = visualRhythmEffects.find(item => item.key === visualSettings.rhythmEffect)?.label || visualSettings.rhythmEffect;
    if (fullscreenBeta) fullscreenBeta.textContent = state.fullscreenBeta ? '\u5f00\u542f' : '\u5173\u95ed';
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
