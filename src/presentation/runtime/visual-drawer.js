  function syncNativeCoverVisibility(force = false) {
    const now = performance.now();
    if (!force && now - visualNativeCoverSyncAt < 600) return;
    visualNativeCoverSyncAt = now;
    const host = visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost();
    const image = host && visibleCoverElement(host);
    const coverElement = image || (host && visibleCoverContainer(host)) || visualStageCoverElement;
    if (!coverElement) {
      syncNativeCoverFullscreenVisibility(host, shouldUseFullscreenParticleDensity());
      return;
    }
    const coverContainer = image ? coverContainerForElement(coverElement) : coverElement;
    const measuredRect = coverElement.getBoundingClientRect();
    const sourceRect = measuredRect.width && measuredRect.height ? measuredRect : visualCoverSourceRect;
    if (!sourceRect?.width || !sourceRect?.height) {
      syncNativeCoverFullscreenVisibility(host, shouldUseFullscreenParticleDensity());
      return;
    }
    if (visualStageCoverElement !== coverElement) {
      visualStageCoverElement = coverElement;
      visualCoveredImage = coverElement;
      visualCoverContainer = coverContainer;
      visualCoverSourceRect = {
        left: sourceRect.left,
        top: sourceRect.top,
        width: sourceRect.width,
        height: sourceRect.height,
        right: sourceRect.right,
        bottom: sourceRect.bottom,
      };
    }
    const fullscreen = shouldUseFullscreenParticleDensity();
    if (visualStageParticles.length) {
      setVisualCoverNodeHidden(coverElement, true);
      setVisualCoverNodeHidden(coverContainer, true);
    }
    syncNativeCoverFullscreenVisibility(host, false);
    debugLog('visual-native-cover-visibility', {
      fullscreen,
      width: Math.round(sourceRect.width),
      height: Math.round(sourceRect.height),
    });
  }

  function createModePlaceholder() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 160 96');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('soda-plugin-mode-placeholder');
    const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    background.setAttribute('width', '160');
    background.setAttribute('height', '96');
    background.setAttribute('rx', '10');
    background.setAttribute('fill', '#151515');
    const wave = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    wave.setAttribute('d', 'M12 60 C32 18 48 82 68 42 S105 26 119 52 S142 72 150 30');
    wave.setAttribute('fill', 'none');
    wave.setAttribute('stroke', '#bdbdbd');
    wave.setAttribute('stroke-width', '3');
    wave.setAttribute('stroke-linecap', 'round');
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', '80');
    dot.setAttribute('cy', '48');
    dot.setAttribute('r', '8');
    dot.setAttribute('fill', '#f1f1f1');
    svg.append(background, wave, dot);
    return svg;
  }

  function closeVisualDrawer() {
    if (!visualDrawer) return;
    visualDrawer.panel.classList.remove('is-open');
    visualDrawer.trigger?.setAttribute('aria-expanded', 'false');
    window.setTimeout(() => {
      if (visualDrawer && !visualDrawer.panel.classList.contains('is-open')) visualDrawer.panel.hidden = true;
    }, 180);
  }

  function setVisualMode(nextMode) {
    visualMode = nextMode === visualModeKey ? visualModeKey : visualNativeModeKey;
    saveVisualMode();
    if (visualDrawer) {
      visualDrawer.panel.querySelectorAll('[data-soda-plugin-mode-card]').forEach(card => {
        card.classList.toggle('active', card.dataset.sodaPluginModeCard === visualMode);
      });
    }
    if (visualMode !== visualModeKey) closeVisualSettings();
    syncVisualStage();
    debugLog('visual-mode-changed', { mode: visualMode });
    showPluginToast(visualMode === visualModeKey
      ? '\u5df2\u5207\u6362\u5230 Mineradio \u8f7b\u91cf\u6b4c\u8bcd\u6a21\u5f0f'
      : '\u5df2\u6062\u590d\u6c7d\u6c34\u539f\u751f\u6b4c\u8bcd', true);
  }

  function openVisualDrawer() {
    if (!visualDrawer) return;
    const opening = visualDrawer.panel.hidden || !visualDrawer.panel.classList.contains('is-open');
    if (!opening) {
      closeVisualDrawer();
      return;
    }
    visualDrawer.panel.hidden = false;
    window.requestAnimationFrame(() => {
      visualDrawer.panel.classList.add('is-open');
      visualDrawer.trigger?.setAttribute('aria-expanded', 'true');
    });
  }

  function createVisualDrawer() {
    if (visualDrawer) return visualDrawer;
    const panel = document.createElement('section');
    panel.className = 'soda-plugin-visual-settings-inline';
    const heading = document.createElement('div');
    heading.className = 'soda-plugin-visual-drawer-title';
    heading.textContent = '\u64ad\u653e\u5668\u6a21\u5f0f';
    const grid = document.createElement('div');
    grid.className = 'soda-plugin-visual-mode-grid';
    const nativeCard = document.createElement('div');
    nativeCard.className = 'soda-plugin-visual-mode-card';
    nativeCard.setAttribute('role', 'button');
    nativeCard.setAttribute('tabindex', '0');
    nativeCard.dataset.sodaPluginModeCard = visualNativeModeKey;
    nativeCard.title = '\u4f7f\u7528\u6c7d\u6c34\u539f\u751f\u64ad\u653e\u754c\u9762';
    const nativeImage = document.createElement('div');
    nativeImage.className = 'soda-plugin-visual-mode-image';
    nativeImage.appendChild(createModePlaceholder());
    const nativeLabel = document.createElement('span');
    nativeLabel.textContent = '\u539f\u751f\u6a21\u5f0f';
    nativeCard.append(nativeImage, nativeLabel);
    nativeCard.addEventListener('click', event => {
      event.stopPropagation();
      setVisualMode(visualNativeModeKey);
    });
    nativeCard.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      setVisualMode(visualNativeModeKey);
    });
    const card = document.createElement('div');
    card.className = 'soda-plugin-visual-mode-card';
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.dataset.sodaPluginModeCard = visualModeKey;
    card.title = '\u4f7f\u7528\u8f7b\u91cf\u7c92\u5b50\u548c\u6b4c\u8bcd\u821e\u53f0';
    const image = document.createElement('div');
    image.className = 'soda-plugin-visual-mode-image';
    image.appendChild(createModePlaceholder());
    const label = document.createElement('span');
    label.textContent = 'Mineradio \u6b4c\u8bcd\u821e\u53f0';
    const settingsButton = document.createElement('button');
    settingsButton.type = 'button';
    settingsButton.className = 'soda-plugin-visual-mode-settings';
    settingsButton.setAttribute('aria-label', '\u8bbe\u7f6e Mineradio \u6b4c\u8bcd\u821e\u53f0');
    settingsButton.title = '\u8bbe\u7f6e';
    const settingsIcon = document.createElement('img');
    settingsIcon.src = visualSettingsIconUrl;
    settingsIcon.alt = '';
    settingsIcon.setAttribute('aria-hidden', 'true');
    settingsButton.appendChild(settingsIcon);
    settingsButton.addEventListener('click', event => {
      event.stopPropagation();
      openVisualSettings();
    });
    card.append(image, label, settingsButton);
    card.addEventListener('click', event => {
      event.stopPropagation();
      setVisualMode(visualMode === visualModeKey ? '' : visualModeKey);
    });
    card.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      setVisualMode(visualMode === visualModeKey ? '' : visualModeKey);
    });
    const settingsPanel = document.createElement('div');
    settingsPanel.className = 'soda-plugin-visual-settings-panel';
    settingsPanel.hidden = true;
    const settingsTitle = document.createElement('div');
    settingsTitle.className = 'soda-plugin-visual-settings-title';
    settingsTitle.textContent = '\u6a21\u5f0f\u8bbe\u7f6e';
    const coverTitle = document.createElement('div');
    coverTitle.className = 'soda-plugin-visual-settings-group-title';
    coverTitle.textContent = '\u5c01\u9762\u7c92\u5b50';
    const coverX = document.createElement('input');
    coverX.type = 'range';
    coverX.min = '-50';
    coverX.max = '50';
    coverX.step = '1';
    const coverY = document.createElement('input');
    coverY.type = 'range';
    coverY.min = '-50';
    coverY.max = '50';
    coverY.step = '1';
    const lyricTitle = document.createElement('div');
    lyricTitle.className = 'soda-plugin-visual-settings-group-title';
    lyricTitle.textContent = '\u6b4c\u8bcd\u6837\u5f0f';
    const lyricFont = document.createElement('select');
    for (const [value, text] of [
      ['MiSans, -apple-system, BlinkMacSystemFont, sans-serif', 'MiSans'],
      ['Arial, sans-serif', 'Arial'],
      ['Georgia, serif', 'Georgia'],
    ]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      lyricFont.appendChild(option);
    }
    const lyricColor = document.createElement('input');
    lyricColor.type = 'color';
    const lyricSize = document.createElement('input');
    lyricSize.type = 'range';
    lyricSize.min = '16';
    lyricSize.max = '64';
    lyricSize.step = '1';
    const particleCount = document.createElement('input');
    particleCount.type = 'range';
    particleCount.min = '256';
    particleCount.max = '4096';
    particleCount.step = '128';
    const rhythmEffect = document.createElement('select');
    visualRhythmEffects.forEach(effect => {
      const option = document.createElement('option');
      option.value = effect.key;
      option.textContent = effect.label;
      rhythmEffect.appendChild(option);
    });
    const backgroundPath = document.createElement('input');
    backgroundPath.type = 'text';
    backgroundPath.value = visualSettings.backgroundPath;
    backgroundPath.spellcheck = false;
    const backgroundBlur = document.createElement('input');
    backgroundBlur.type = 'range';
    backgroundBlur.min = '0';
    backgroundBlur.max = '32';
    backgroundBlur.step = '1';
    const nativeBackdrop = document.createElement('select');
    for (const [value, text] of [
      ['keep', '\u4fdd\u6301\u6c7d\u6c34\u80cc\u666f\u8272'],
      ['disabled', '\u5173\u95ed\u6c7d\u6c34\u80cc\u666f\u906e\u7f69'],
    ]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      nativeBackdrop.appendChild(option);
    }
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'soda-plugin-visual-settings-done';
    done.textContent = '\u5b8c\u6210\u8bbe\u7f6e';
    done.addEventListener('click', event => {
      event.stopPropagation();
      closeVisualSettings();
    });
    bindVisualSetting(coverX, 'coverX', Number);
    bindVisualSetting(coverY, 'coverY', Number);
    bindVisualSetting(lyricFont, 'lyricFont');
    bindVisualSetting(lyricColor, 'lyricColor');
    bindVisualSetting(lyricSize, 'lyricSize', Number);
    bindVisualSetting(particleCount, 'particleCount', Number);
    bindVisualSetting(rhythmEffect, 'rhythmEffect');
    bindVisualSetting(backgroundPath, 'backgroundPath', value => String(value).trim());
    bindVisualSetting(backgroundBlur, 'backgroundBlur', Number);
    bindVisualSetting(nativeBackdrop, 'disableNativeLyricsBackdrop', value => value === 'disabled');
    settingsPanel.append(
      settingsTitle,
      coverTitle,
      createVisualSettingRow('\u6c34\u5e73\u4f4d\u7f6e', coverX),
      createVisualSettingRow('\u5782\u76f4\u4f4d\u7f6e', coverY),
      lyricTitle,
      createVisualSettingRow('\u5b57\u4f53', lyricFont),
      createVisualSettingRow('\u989c\u8272', lyricColor),
      createVisualSettingRow('\u5927\u5c0f', lyricSize),
      createVisualSettingRow('\u7c92\u5b50\u6570\u91cf', particleCount),
      createVisualSettingRow('\u5f8b\u52a8\u6548\u679c', rhythmEffect),
      createVisualSettingRow('\u80cc\u666f\u89c6\u9891', backgroundPath),
      createVisualSettingRow('\u80cc\u666f\u6a21\u7cca', backgroundBlur),
      createVisualSettingRow('\u6c7d\u6c34\u6b4c\u8bcd\u80cc\u666f\u906e\u7f69', nativeBackdrop),
      done,
    );
    grid.append(nativeCard, card);
    panel.append(heading, grid, settingsPanel);
    createVisualFullscreenButton();
    visualDrawer = {
      panel,
      nativeCard,
      card,
      settingsPanel,
      coverX,
      coverY,
      lyricFont,
      lyricColor,
      lyricSize,
      particleCount,
      rhythmEffect,
      backgroundPath,
      backgroundBlur,
      nativeBackdrop,
    };
    visualDrawer.panel.querySelectorAll('[data-soda-plugin-mode-card]').forEach(item => {
      item.classList.toggle('active', item.dataset.sodaPluginModeCard === visualMode);
    });
    return visualDrawer;
  }
