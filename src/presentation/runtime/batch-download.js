  let batchDownloadButton;
  let batchDownloadAnchor;

  function batchRows() {
    return [...document.querySelectorAll('.row')].filter(row => (
      row.querySelector('.col.track') && !row.closest('.bottom-player, [class*="bottom-player"]')
    ));
  }

  function rowChecked(row) {
    return row.querySelector('[data-soda-plugin-batch-checkbox]')?.checked === true;
  }

  function selectedBatchRows() {
    return batchRows().filter(rowChecked);
  }

  function createCheckbox(row) {
    if (row.querySelector('[data-soda-plugin-batch-checkbox]')) return;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'soda-plugin-batch-checkbox';
    checkbox.setAttribute('data-soda-plugin-batch-checkbox', '');
    checkbox.setAttribute('aria-label', '\u9009\u62e9\u6b4c\u66f2');
    checkbox.addEventListener('click', event => {
      event.stopPropagation();
      syncBatchDownloadControls();
    });
    const anchor = row.querySelector('.index') || row.firstElementChild;
    anchor?.prepend(checkbox);
  }

  function locatePlaylistOverflow() {
    const heading = [...document.querySelectorAll('button, .button, [role="button"]')]
      .find(node => /\u64ad\u653e\u5168\u90e8/.test(node.textContent || ''));
    const scope = heading?.parentElement?.parentElement || document.querySelector('.playlist-header');
    return [...(scope || document).querySelectorAll('button, .button, [role="button"]')]
      .find(node => /more|ellipsis|overflow|dot|\u66f4\u591a/.test(`${node.className} ${node.getAttribute('aria-label') || ''} ${node.textContent || ''}`.toLowerCase()));
  }

  function createBatchButton(anchor) {
    if (batchDownloadButton && batchDownloadButton.isConnected && batchDownloadAnchor === anchor) return;
    batchDownloadButton?.remove();
    if (!anchor) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'soda-plugin-batch-download-button';
    button.setAttribute('data-soda-plugin-batch-download', '');
    button.textContent = '\u6279\u91cf\u4e0b\u8f7d';
    button.disabled = true;
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const rows = selectedBatchRows();
      if (!rows.length) return;
      rows.forEach(row => {
        const playable = playableFromElement(row);
        if (!playable) return;
        const available = qualityOptions(playable).map(option => option.key);
        const quality = state.batchMode === 'highest'
          ? bestAvailableAudioQuality(available) || 'highest'
          : state.quality;
        startDownload(playable, row, { qualityOverride: quality });
      });
      rows.forEach(row => {
        const checkbox = row.querySelector('[data-soda-plugin-batch-checkbox]');
        if (checkbox) checkbox.checked = false;
      });
      syncBatchDownloadControls();
    });
    anchor.parentElement?.insertBefore(button, anchor);
    batchDownloadButton = button;
    batchDownloadAnchor = anchor;
  }

  function syncBatchDownloadControls() {
    batchRows().forEach(createCheckbox);
    const anchor = locatePlaylistOverflow();
    createBatchButton(anchor);
    if (batchDownloadButton) batchDownloadButton.disabled = selectedBatchRows().length === 0;
  }
