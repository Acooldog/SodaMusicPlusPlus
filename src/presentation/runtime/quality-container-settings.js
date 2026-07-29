  const qualityContainerRows = [
    ['medium', '\u6807\u51c6\u97f3\u8d28\u6307\u5b9a\u8f93\u51fa\u5bb9\u5668'],
    ['highest', '\u6781\u9ad8\u97f3\u8d28\u6307\u5b9a\u8f93\u51fa\u5bb9\u5668'],
    ['lossless', '\u65e0\u635f\u97f3\u4e50\u6307\u5b9a\u8f93\u51fa\u5bb9\u5668'],
    ['spatial', '\u8d85\u6e05\u5168\u666f\u58f0\u6307\u5b9a\u8f93\u51fa\u5bb9\u5668'],
    ['hi_res', '\u5f55\u97f3\u5ba4\u97f3\u8d28\u6307\u5b9a\u8f93\u51fa\u5bb9\u5668'],
  ];

  function qualityContainerLabel(format) {
    return normalizeAudioFormat(format) === 'source'
      ? '\u6c7d\u6c34\u9ed8\u8ba4\u5bb9\u5668(\u9ed8\u8ba4)'
      : audioFormatLabel(format);
  }

  function qualityContainerOptions() {
    return audioFormatOptions().map(option => ({
      ...option,
      label: option.key === 'source' ? '\u6c7d\u6c34\u9ed8\u8ba4\u5bb9\u5668(\u9ed8\u8ba4)' : option.label,
    }));
  }

  function createPluginContainerSection() {
    const section = scopedElement('div', settingScope, 'menu-item');
    section.setAttribute(sectionMarker, '');
    section.setAttribute('data-soda-plugin-section', 'container');
    section.setAttribute('data-soda-plugin-version', version);
    const title = scopedElement('span', settingScope, 'title');
    title.textContent = '\u6307\u5b9a\u8f93\u51fa\u5bb9\u5668';
    const card = mark(document.createElement('div'), cardScope);
    card.className = 'card soda-plugin-settings-card';
    qualityContainerRows.forEach(([quality, label]) => {
      card.append(createRow(
        `container-${quality}`,
        label,
        qualityContainerLabel(state.qualityFormats?.[quality]),
      ));
    });
    section.append(title, card);
    return section;
  }

  function updateQualityContainerValues(section) {
    qualityContainerRows.forEach(([quality]) => {
      const value = section.querySelector(`[data-soda-plugin-value-container-${quality}]`);
      if (value) value.textContent = qualityContainerLabel(state.qualityFormats?.[quality]);
    });
  }

  function bindQualityContainerRows(section) {
    if (section.__sodaPluginQualityContainersBound) return;
    section.__sodaPluginQualityContainersBound = true;
    qualityContainerRows.forEach(([quality]) => {
      section.querySelector(`[${rowMarker}="container-${quality}"]`)?.addEventListener('click', event => {
        event.stopPropagation();
        openChoiceMenu(
          event.currentTarget,
          qualityContainerOptions(),
          state.qualityFormats?.[quality] || 'source',
          format => {
            state.qualityFormats[quality] = normalizeAudioFormat(format);
            saveState();
            updateQualityContainerValues(section);
            showPluginToast(`${qualityLabels[quality]}\u8f93\u51fa\u5bb9\u5668\u5df2\u8bbe\u4e3a${qualityContainerLabel(format)}`, true);
          },
        );
      });
    });
  }
