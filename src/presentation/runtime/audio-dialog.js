  function createAudioDialog() {
    if (audioDialog) return audioDialog;
    const mask = document.createElement('div');
    mask.className = 'overlay dialog-mask soda-plugin-audio-dialog';
    mask.setAttribute('data-soda-plugin-audio-dialog', '');
    mask.hidden = true;
    const dialog = document.createElement('div');
    dialog.className = 'dialog soda-plugin-native-dialog';
    dialog.setAttribute(nativeMenuScope, '');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'soda-plugin-audio-dialog-title');
    const header = document.createElement('div');
    header.className = 'header soda-plugin-native-dialog-header';
    const title = document.createElement('div');
    title.className = 'title soda-plugin-native-dialog-title';
    title.id = 'soda-plugin-audio-dialog-title';
    title.textContent = '\u81ea\u5b9a\u4e49\u97f3\u6548';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'close icon soda-plugin-native-dialog-close';
    close.setAttribute('aria-label', '\u5173\u95ed');
    close.textContent = '\u00d7';
    header.append(title, close);
    const body = document.createElement('div');
    body.className = 'content soda-plugin-audio-dialog-body';

    const equalizerTitle = document.createElement('div');
    equalizerTitle.className = 'soda-plugin-audio-section-title';
    equalizerTitle.textContent = '\u5747\u8861\u5668';
    const nativeEffectRow = document.createElement('label');
    nativeEffectRow.className = 'soda-plugin-audio-select-row';
    const nativeEffectLabel = document.createElement('span');
    nativeEffectLabel.textContent = '\u6c7d\u6c34\u539f\u751f\u97f3\u6548';
    const nativeEffect = document.createElement('button');
    nativeEffect.type = 'button';
    nativeEffect.className = 'setting-menu-item soda-plugin-audio-native-effect';
    nativeEffect.setAttribute('data-soda-plugin-audio-native-effect', '');
    const nativeEffectValue = document.createElement('span');
    nativeEffectValue.className = 'soda-plugin-audio-native-effect-value';
    nativeEffect.appendChild(nativeEffectValue);
    nativeEffect.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      openNativeAudioEffectMenu();
    });
    nativeEffectRow.append(nativeEffectLabel, nativeEffect);
    const presetRow = document.createElement('div');
    presetRow.className = 'soda-plugin-audio-preset-row';
    const presetLabel = document.createElement('span');
    presetLabel.textContent = '\u9884\u8bbe';
    const preset = document.createElement('select');
    preset.setAttribute('data-soda-plugin-audio-preset', '');
    audioPresetOptions.concat([{ key: 'custom', label: '\u81ea\u5b9a\u4e49' }]).forEach(optionValue => {
      const option = document.createElement('option');
      option.value = optionValue.key;
      option.textContent = optionValue.label;
      preset.appendChild(option);
    });
    const savePreset = document.createElement('button');
    savePreset.type = 'button';
    savePreset.className = 'soda-plugin-audio-save';
    savePreset.textContent = '\u4fdd\u5b58';
    presetRow.append(presetLabel, preset, savePreset);
    const bands = document.createElement('div');
    bands.className = 'soda-plugin-audio-band-grid';
    audioBandFrequencies.forEach((frequency, index) => {
      const item = document.createElement('label');
      item.className = 'soda-plugin-audio-band';
      const output = document.createElement('span');
      output.className = 'soda-plugin-audio-band-value';
      output.dataset.sodaPluginAudioBandValue = String(index);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = '-12';
      input.max = '12';
      input.step = '1';
      input.dataset.sodaPluginAudioBand = String(index);
      const label = document.createElement('span');
      label.textContent = frequency >= 1000 ? `${frequency / 1000}k` : String(frequency);
      item.append(output, input, label);
      input.addEventListener('input', () => updateAudioSetting('band', {
        index,
        value: input.value,
      }));
      bands.appendChild(item);
    });
    preset.addEventListener('change', () => {
      const selected = audioPresetOptions.find(option => option.key === preset.value);
      if (!selected) return;
      audioSettings.preset = selected.key;
      audioSettings.customEnabled = true;
      audioSettings.bands = selected.values.slice();
      saveAudioSettings();
      updateAudioDialogValues();
    });
    savePreset.addEventListener('click', () => {
      audioSettings.customEnabled = true;
      saveAudioSettings();
      showPluginToast('\u81ea\u5b9a\u4e49\u97f3\u6548\u5df2\u4fdd\u5b58', true);
    });

    const enhanceTitle = document.createElement('div');
    enhanceTitle.className = 'soda-plugin-audio-section-title';
    enhanceTitle.textContent = '\u589e\u5f3a\u97f3\u6548';
    const enhanceGrid = document.createElement('div');
    enhanceGrid.className = 'soda-plugin-audio-enhance-grid';
    const enhanceControls = [
      ['low', '\u4f4e\u97f3', -12, 12, 'dB'],
      ['high', '\u9ad8\u97f3', -12, 12, 'dB'],
      ['ambienceDepth', '\u73af\u5883\u6df1\u5ea6', 0, 100, '%'],
      ['ambienceStrength', '\u73af\u5883\u5f3a\u5ea6', 0, 100, '%'],
    ];
    enhanceControls.forEach(([key, labelText, min, max, unit]) => {
      const row = document.createElement('label');
      row.className = 'soda-plugin-audio-slider-row';
      const head = document.createElement('span');
      head.textContent = labelText;
      const output = document.createElement('output');
      output.dataset.sodaPluginAudioValue = key;
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = '1';
      input.dataset.sodaPluginAudio = key;
      input.addEventListener('input', () => updateAudioSetting(key, input.value));
      row.append(head, input, output);
      enhanceGrid.appendChild(row);
    });
    const ambienceRow = document.createElement('label');
    ambienceRow.className = 'soda-plugin-audio-select-row';
    const ambienceLabel = document.createElement('span');
    ambienceLabel.textContent = '\u73af\u5883\u97f3\u6548';
    const ambience = document.createElement('select');
    ambience.setAttribute('data-soda-plugin-audio-ambience', '');
    [
      ['none', '\u65e0'],
      ['room', '\u5c0f\u623f\u95f4'],
      ['hall', '\u5927\u5385'],
      ['cafe', '\u5496\u5561\u5385'],
    ].forEach(([value, labelText]) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = labelText;
      ambience.appendChild(option);
    });
    ambience.addEventListener('change', () => updateAudioSetting('ambience', ambience.value));
    ambienceRow.append(ambienceLabel, ambience);
    const footer = document.createElement('div');
    footer.className = 'footer soda-plugin-native-dialog-footer';
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'button confirm-button info soda-plugin-audio-save';
    done.textContent = '\u5b8c\u6210';
    footer.appendChild(done);
    body.append(equalizerTitle, nativeEffectRow, presetRow, bands, enhanceTitle, enhanceGrid, ambienceRow, footer);
    dialog.append(header, body);
    mask.appendChild(dialog);
    close.addEventListener('click', closeAudioDialog);
    done.addEventListener('click', closeAudioDialog);
    mask.addEventListener('click', event => {
      if (event.target === mask) closeAudioDialog();
    });
    document.body.appendChild(mask);
    audioDialog = mask;
    updateAudioDialogValues();
    return audioDialog;
  }
