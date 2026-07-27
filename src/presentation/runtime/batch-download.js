  let batchDownloadButton;
  let batchDownloadAnchor;
  let batchSelectAll;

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

  function createSelectAll(rows) {
    const first = rows[0];
    if (!first) return;
    const parent = first.parentElement;
    if (!parent) return;
    if (!batchSelectAll || !batchSelectAll.isConnected || batchSelectAll.parentElement !== parent) {
      batchSelectAll?.remove();
      batchSelectAll = document.createElement('input');
      batchSelectAll.type = 'checkbox';
      batchSelectAll.className = 'soda-plugin-batch-checkbox soda-plugin-batch-select-all';
      batchSelectAll.setAttribute('data-soda-plugin-batch-select-all', '');
      batchSelectAll.setAttribute('aria-label', '\u5168\u9009\u5f53\u524d\u6b4c\u5355');
      batchSelectAll.addEventListener('click', event => {
        event.stopPropagation();
        const checked = batchSelectAll.checked;
        rows.forEach(row => {
          const checkbox = row.querySelector('[data-soda-plugin-batch-checkbox]');
          if (checkbox) checkbox.checked = checked;
        });
        syncBatchDownloadControls();
      });
      parent.insertBefore(batchSelectAll, first);
    }
    const selected = selectedBatchRows().length;
    batchSelectAll.checked = rows.length > 0 && selected === rows.length;
    batchSelectAll.indeterminate = selected > 0 && selected < rows.length;
  }

  function locatePlaylistOverflow() {
    const heading = [...document.querySelectorAll('button, .button, [role="button"]')]
      .find(node => /\u64ad\u653e\u5168\u90e8/.test(node.textContent || ''));
    const scope = heading?.parentElement?.parentElement || document.querySelector('.playlist-header') || document.body;
    const headingRect = heading?.getBoundingClientRect();
    const candidates = [...scope.querySelectorAll('button, .button, [role="button"], [class*="more"], [class*="ellipsis"]')]
      .filter(node => !node.closest('.bottom-player, [class*="bottom-player"]'))
      .filter(node => node !== heading && !String(node.textContent || '').trim());
    const nearby = headingRect
      ? candidates.filter(node => {
        const rect = node.getBoundingClientRect();
        return rect.top >= headingRect.top - 28 && rect.top <= headingRect.bottom + 28 && rect.left > headingRect.right - 20;
      })
      : candidates;
    const anchor = (nearby.length ? nearby : candidates).sort((left, right) => (
      right.getBoundingClientRect().left - left.getBoundingClientRect().left
    ))[0];
    if (!anchor) debugLog('batch-download-anchor-missing', { heading: heading ? describeElement(heading) : null, candidateCount: candidates.length });
    return anchor;
  }

  function createBatchButton(anchor) {
    if (batchDownloadButton && batchDownloadButton.isConnected && batchDownloadAnchor === anchor) return;
    batchDownloadButton?.remove();
    const fallback = [...document.querySelectorAll('button, .button, [role="button"]')]
      .find(node => /\u64ad\u653e\u5168\u90e8/.test(node.textContent || ''));
    const target = anchor || fallback;
    if (!target) {
      debugLog('batch-download-button-missing-target');
      return;
    }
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
        const available = Array.isArray(playable.bit_rates) && playable.bit_rates.length
          ? qualityOptions(playable).map(option => option.key)
          : [];
        const quality = state.batchMode === 'highest'
          ? bestAvailableAudioQuality(available) || state.quality
          : state.quality;
        startDownload(playable, row, { qualityOverride: quality });
      });
      rows.forEach(row => {
        const checkbox = row.querySelector('[data-soda-plugin-batch-checkbox]');
        if (checkbox) checkbox.checked = false;
      });
      syncBatchDownloadControls();
    });
    target.parentElement?.insertBefore(button, target);
    batchDownloadButton = button;
    batchDownloadAnchor = target;
  }

  function syncBatchDownloadControls() {
    const rows = batchRows();
    rows.forEach(createCheckbox);
    createSelectAll(rows);
    const anchor = locatePlaylistOverflow();
    createBatchButton(anchor);
    if (batchDownloadButton) batchDownloadButton.disabled = selectedBatchRows().length === 0;
  }
