  function syncVisualStage() {
    const host = visibleLyricsHost();
    const coverElement = host ? visibleCoverElement(host) : undefined;
    if (visualMode !== visualModeKey) {
      stopVisualBackground();
      stopVisualStage();
      document.querySelectorAll('.soda-plugin-mineradio-host').forEach(node => node.classList.remove('soda-plugin-mineradio-host'));
      return;
    }
    syncVisualBackground();
    if (!host) {
      stopVisualLyricsStage();
      stopVisualStage();
      return;
    }
    visualStageHostElement = host;
    syncVisualLyricsStage();
    if (!coverElement) {
      const now = performance.now();
      if (visualStage?.isConnected && visualStageMissingSince === undefined) {
        visualStageMissingSince = now;
      }
      const canKeepExistingStage = visualStage?.isConnected
        && visualStageMissingSince !== undefined
        && now - visualStageMissingSince < visualStageRerenderGraceMs;
      if (canKeepExistingStage) {
        if (host) {
          host.classList.add('soda-plugin-mineradio-host');
          applyVisualSettings(host);
        }
        return;
      }
      stopVisualStage(true);
      syncVisualLyricsStage();
      host.classList.remove('soda-plugin-mineradio-host');
      return;
    }
    visualStageMissingSince = undefined;
    host.classList.add('soda-plugin-mineradio-host');
    startVisualStage(coverElement);
  }

  function syncVisualDrawer() {
    const host = visibleLyricsHost();
    const visible = Boolean(host);
    if (visualFullscreenButton) {
      visualFullscreenButton.hidden = !visible || visualMode !== visualModeKey;
      visualFullscreenButton.style.top = '48px';
      visualFullscreenButton.style.right = '20px';
    }
    document.querySelectorAll(`[${visualTriggerMarker}], [${visualDrawerMarker}]`).forEach(node => node.remove());
    syncVisualStage();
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

  function createNativeChevron() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '24');
    svg.setAttribute('height', '24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('fill-rule', 'evenodd');
    path.setAttribute('clip-rule', 'evenodd');
    path.setAttribute('d', 'M8.47 5.47a.75.75 0 0 0 0 1.06L13.94 12l-5.47 5.47a.75.75 0 1 0 1.06 1.06l6-6a.75.75 0 0 0 0-1.06l-6-6a.75.75 0 0 0-1.06 0');
    svg.appendChild(path);
    return svg;
  }

  function updateAudioDialogValues() {
    if (!audioDialog) return;
    audioDialog.querySelectorAll('[data-soda-plugin-audio-band]').forEach(control => {
      const index = Number(control.dataset.sodaPluginAudioBand);
      control.value = String(audioSettings.bands[index] ?? 0);
      const output = audioDialog.querySelector(`[data-soda-plugin-audio-band-value="${index}"]`);
      if (output) output.textContent = `${Math.round(audioSettings.bands[index] || 0)} dB`;
    });
    const values = {
      low: audioSettings.low,
      high: audioSettings.high,
      ambienceDepth: audioSettings.ambienceDepth,
      ambienceStrength: audioSettings.ambienceStrength,
    };
    Object.entries(values).forEach(([key, value]) => {
      const control = audioDialog.querySelector(`[data-soda-plugin-audio="${key}"]`);
      if (control) control.value = String(value);
      const output = audioDialog.querySelector(`[data-soda-plugin-audio-value="${key}"]`);
      if (output) output.textContent = key === 'ambienceDepth' || key === 'ambienceStrength'
        ? `${Math.round(value)}%`
        : `${Math.round(value)} dB`;
    });
    const preset = audioDialog.querySelector('[data-soda-plugin-audio-preset]');
    const ambience = audioDialog.querySelector('[data-soda-plugin-audio-ambience]');
    const nativeEffect = audioDialog.querySelector('[data-soda-plugin-audio-native-effect]');
    if (preset) preset.value = audioPresetOptions.some(option => option.key === audioSettings.preset)
      ? audioSettings.preset : 'custom';
    if (ambience) ambience.value = audioSettings.ambience;
    if (nativeEffect) {
      const selected = nativeAudioEffectOptions.find(([key]) => key === audioSettings.nativeEffect);
      const value = nativeEffect.querySelector('.soda-plugin-audio-native-effect-value');
      if (value) value.textContent = selected?.[1] || '\u65e0';
      nativeEffect.dataset.sodaPluginAudioNativeEffectValue = audioSettings.nativeEffect;
    }
    syncNativeAudioPluginBanner();
  }

  function updateAudioSetting(key, value) {
    if (key === 'band') {
      const index = Number(value.index);
      if (Number.isInteger(index) && index >= 0 && index < audioSettings.bands.length) {
        audioSettings.bands[index] = clampAudioValue(value.value, -12, 12);
        audioSettings.preset = 'custom';
        audioSettings.customEnabled = true;
      }
    } else if (key === 'low' || key === 'high') {
      audioSettings[key] = clampAudioValue(value, -12, 12);
      audioSettings.preset = 'custom';
      audioSettings.customEnabled = true;
    } else if (key === 'ambienceDepth' || key === 'ambienceStrength') {
      audioSettings[key] = clampAudioValue(value, 0, 100);
      audioSettings.customEnabled = true;
    } else if (key === 'ambience') {
      audioSettings.ambience = String(value || 'none');
    } else if (key === 'nativeEffect') {
      audioSettings.nativeEffect = String(value || 'none');
      audioSettings.customEnabled = false;
      selectNativeAudioEffect(audioSettings.nativeEffect);
    }
    saveAudioSettings();
    debugLogThrottled('custom-audio-control-changed', {
      key,
      value: key === 'band' ? value.value : audioSettings[key],
      customEnabled: audioSettings.customEnabled,
    }, 300, `custom-audio-control-${key}`);
    updateAudioDialogValues();
  }

  function findNativeAudioEffectItem(label) {
    const expected = String(label || '').trim();
    if (!expected) return undefined;
    const candidates = [...document.querySelectorAll('button, [role="menuitem"], .menu-item, [class*="effect"]')]
      .filter(node => !node.closest('[data-soda-plugin-audio-dialog]'))
      .map(node => ({ node, text: String(node.textContent || '').trim() }))
      .filter(item => item.text && item.text.includes(expected));
    return candidates.find(item => item.text === expected)?.node
      || candidates.sort((left, right) => left.text.length - right.text.length)[0]?.node;
  }

  function findNativeAudioMenu() {
    const item = findNativeAudioEffectItem(nativeAudioEffectOptions[1][1]);
    return item?.closest('.menu, [role="menu"], [class*="effect"]') || item?.parentElement;
  }

  function syncNativeAudioPluginBanner() {
    const menu = findNativeAudioMenu();
    if (!menu) {
      debugLogThrottled('custom-audio-menu-unresolved', {}, 2500, 'custom-audio-menu-unresolved');
      return;
    }
    const existing = menu.querySelector('[data-soda-plugin-native-custom-audio]');
    const banner = existing || (() => {
      const sample = findNativeAudioEffectItem(nativeAudioEffectOptions[0][1]);
      const item = sample ? sample.cloneNode(false) : document.createElement('div');
      item.setAttribute('data-soda-plugin-native-custom-audio', '');
      item.classList.add('soda-plugin-native-custom-audio-banner');
      const check = document.createElement('span');
      check.className = 'soda-plugin-native-audio-check';
      check.textContent = '\u2713';
      item.appendChild(check);
      item.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        debugLog('custom-audio-native-entry-clicked');
        openAudioDialog('native-effect-menu');
      });
      menu.prepend(item);
      return item;
    })();
    const check = banner.querySelector('.soda-plugin-native-audio-check');
    banner.classList.toggle('selected', audioSettings.customEnabled);
    banner.textContent = audioSettings.customEnabled
      ? '\u6b63\u5728\u4f7f\u7528\u63d2\u4ef6\u81ea\u5b9a\u4e49\u97f3\u6548'
      : '\u63d2\u4ef6\u81ea\u5b9a\u4e49\u97f3\u6548';
    if (check) {
      banner.appendChild(check);
      check.hidden = !audioSettings.customEnabled;
    }
    debugLogThrottled('custom-audio-menu-synced', {
      customEnabled: audioSettings.customEnabled,
      menu: describeElement(menu),
    }, 2500, 'custom-audio-menu-synced');
  }

  function bindNativeAudioEffectClicks() {
    if (document.__sodaPluginNativeAudioBound) return;
    document.__sodaPluginNativeAudioBound = true;
    document.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target : null;
      const item = target?.closest('button, [role="menuitem"], .menu-item, [class*="effect"]');
      if (!item || item.hasAttribute('data-soda-plugin-native-custom-audio')) return;
      const menu = item.closest('.menu, [role="menu"], [class*="effect"]');
      if (!menu) return;
      const menuText = String(menu.textContent || '');
      if (nativeAudioEffectOptions.filter(([, label]) => menuText.includes(label)).length < 2) return;
      const text = String(item.textContent || '').trim();
      const option = nativeAudioEffectOptions.find(([, label]) => text.includes(label));
      if (!option) return;
      audioSettings.nativeEffect = option[0];
      audioSettings.customEnabled = false;
      saveAudioSettings();
      updateAudioDialogValues();
      debugLog('native-audio-effect-clicked', { key: option[0], label: option[1] });
    }, true);
  }

  function openNativeAudioEffectMenu() {
    bindNativeAudioEffectClicks();
    const trigger = [...document.querySelectorAll('button, [role="button"], .button, .button-icon')]
      .filter(node => !node.closest('[data-soda-plugin-audio-dialog]'))
      .find(node => String(node.textContent || '').trim().includes('\u97f3\u6548')
        || String(node.getAttribute('aria-label') || '').includes('\u97f3\u6548'));
    if (!trigger) {
      debugLog('native-audio-menu-unresolved');
      return;
    }
    trigger.click();
    window.setTimeout(syncNativeAudioPluginBanner, 50);
    window.setTimeout(syncNativeAudioPluginBanner, 180);
  }

  function selectNativeAudioEffect(key) {
    const option = nativeAudioEffectOptions.find(([value]) => value === key);
    if (!option) return;
    const [, label] = option;
    let item = findNativeAudioEffectItem(label);
    if (!item) {
      const trigger = [...document.querySelectorAll('button, [role="button"], .button, .button-icon')]
        .filter(node => !node.closest('[data-soda-plugin-audio-dialog]'))
        .find(node => String(node.textContent || '').trim().includes('\u97f3\u6548')
          || String(node.getAttribute('aria-label') || '').includes('\u97f3\u6548'));
      if (trigger) {
        trigger.click();
        window.setTimeout(() => {
          const delayedItem = findNativeAudioEffectItem(label);
          if (delayedItem) delayedItem.click();
          else debugLog('native-audio-effect-unresolved', { key, label });
          syncNativeAudioPluginBanner();
        }, 80);
        return;
      }
    }
    if (item) {
      item.click();
      debugLog('native-audio-effect-selected', { key, label });
      syncNativeAudioPluginBanner();
      return;
    }
    debugLog('native-audio-effect-unresolved', { key, label });
    if (key !== 'none') showPluginToast(`\u672a\u627e\u5230\u6c7d\u6c34\u539f\u751f\u97f3\u6548\uff1a${label}`);
  }
