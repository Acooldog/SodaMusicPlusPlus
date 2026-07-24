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
    if (!host || !coverElement) {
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
      stopVisualStage();
      if (host) host.classList.remove('soda-plugin-mineradio-host');
      return;
    }
    visualStageMissingSince = undefined;
    host.classList.add('soda-plugin-mineradio-host');
    visualStageHostElement = host;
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
    if (nativeEffect) nativeEffect.value = audioSettings.nativeEffect;
  }

  function updateAudioSetting(key, value) {
    if (key === 'band') {
      const index = Number(value.index);
      if (Number.isInteger(index) && index >= 0 && index < audioSettings.bands.length) {
        audioSettings.bands[index] = clampAudioValue(value.value, -12, 12);
        audioSettings.preset = 'custom';
      }
    } else if (key === 'low' || key === 'high') {
      audioSettings[key] = clampAudioValue(value, -12, 12);
      audioSettings.preset = 'custom';
    } else if (key === 'ambienceDepth' || key === 'ambienceStrength') {
      audioSettings[key] = clampAudioValue(value, 0, 100);
    } else if (key === 'ambience') {
      audioSettings.ambience = String(value || 'none');
    } else if (key === 'nativeEffect') {
      audioSettings.nativeEffect = String(value || 'none');
      selectNativeAudioEffect(audioSettings.nativeEffect);
    }
    saveAudioSettings();
    updateAudioDialogValues();
  }

  function findNativeAudioEffectItem(label) {
    const expected = String(label || '').trim();
    if (!expected) return undefined;
    return [...document.querySelectorAll('button, [role="menuitem"], .menu-item, [class*="effect"]')]
      .filter(node => !node.closest('[data-soda-plugin-audio-dialog]'))
      .find(node => String(node.textContent || '').trim() === expected);
  }

  function selectNativeAudioEffect(key) {
    const option = nativeAudioEffectOptions.find(([value]) => value === key);
    if (!option) return;
    const [, label] = option;
    let item = findNativeAudioEffectItem(label);
    if (!item) {
      const trigger = [...document.querySelectorAll('button, [role="button"], .button, .button-icon')]
        .filter(node => !node.closest('[data-soda-plugin-audio-dialog]'))
        .find(node => String(node.textContent || '').trim() === '\u97f3\u6548'
          || String(node.getAttribute('aria-label') || '').includes('\u97f3\u6548'));
      if (trigger) {
        trigger.click();
        window.setTimeout(() => {
          const delayedItem = findNativeAudioEffectItem(label);
          if (delayedItem) delayedItem.click();
          else debugLog('native-audio-effect-unresolved', { key, label });
        }, 80);
        return;
      }
    }
    if (item) {
      item.click();
      debugLog('native-audio-effect-selected', { key, label });
      return;
    }
    debugLog('native-audio-effect-unresolved', { key, label });
    if (key !== 'none') showPluginToast(`\u672a\u627e\u5230\u6c7d\u6c34\u539f\u751f\u97f3\u6548\uff1a${label}`);
  }
