  let batchDownloadButton;
  let batchDownloadAnchor;
  let batchSelectAll;
  let batchContext;

  function clearBatchControls() {
    batchDownloadButton?.remove();
    batchSelectAll?.remove();
    document.querySelectorAll('[data-soda-plugin-batch-checkbox]').forEach(node => node.remove());
    batchDownloadButton = undefined;
    batchDownloadAnchor = undefined;
    batchSelectAll = undefined;
    batchContext = undefined;
  }

  function activeNavigationText() {
    return [...document.querySelectorAll(
      '.nav-item.active, .nav-item.is-active, [role="tab"][aria-selected="true"]',
    )].map(node => String(node.textContent || '').replace(/\s+/g, '').trim()).join(' ');
  }

  function locatePlaylistContext() {
    if (!state.enabled) return undefined;
    if (document.body.classList.contains('soda-plugin-download-page-open')) return undefined;
    let heading = [...document.querySelectorAll('button, .button, [role="button"]')]
      .filter(node => {
        const rect = node.getBoundingClientRect();
        const style = window.getComputedStyle(node);
        return rect.width > 0 && rect.height > 0
          && style.display !== 'none' && style.visibility !== 'hidden';
      })
      .find(node => /^播放全部/.test(String(node.textContent || '').trim()));
    if (!heading) {
      heading = [...document.querySelectorAll('button, .button, [role="button"]')]
        .find(node => /^\u64ad\u653e\u5168\u90e8/.test(String(node.textContent || '').trim()));
    }
    if (!heading) {
      debugLogThrottled('batch-playlist-heading-missing', {}, 1600, 'batch-playlist-heading-missing');
      return undefined;
    }
    const navigation = activeNavigationText();
    if (['\u5386\u53f2\u64ad\u653e', '\u63a8\u8350', '\u542c\u6b4c\u6a21\u5f0f', '\u641c\u7d22', '\u4e0b\u8f7d\u5217\u8868']
      .some(label => navigation.includes(label))) return undefined;
    if (/(历史播放|推荐|听歌模式|搜索|下载列表)/.test(activeNavigationText())) return undefined;
    const page = heading.closest('.page') || document.body;
    let scope = heading.closest('.playlist-header, [class*="playlist-header"], [class*="playlist-detail"], [class*="album-detail"]');
    if (!scope) {
      let cursor = heading.parentElement;
      for (let depth = 0; cursor && depth < 6; depth += 1, cursor = cursor.parentElement) {
        if (cursor.querySelector('.row .col.track')) {
          scope = cursor;
          break;
        }
      }
    }
    if (!scope || !page.contains(scope)) return undefined;
    const rows = [...scope.querySelectorAll('.row')].filter(row => (
      row.querySelector('.col.track') && !row.closest('.bottom-player, [class*="bottom-player"]')
    ));
    if (!rows.length) return undefined;
    return { heading, scope, rows };
  }

  function rowChecked(row) {
    return row.querySelector('[data-soda-plugin-batch-checkbox]')?.checked === true;
  }

  function selectedBatchRows() {
    return (batchContext?.rows || []).filter(rowChecked);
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

  function createSelectAll(rows, scope) {
    let header = [...scope.querySelectorAll('.header, .table-header, .row')]
      .find(node => /歌曲|歌手|专辑|时长/.test(String(node.textContent || '')) && !rows.includes(node));
    if (!header) {
      header = [...scope.querySelectorAll('.header, .table-header, .row')]
        .find(node => /\u6b4c\u66f2|\u6b4c\u624b|\u4e13\u8f91|\u65f6\u957f/.test(String(node.textContent || '')) && !rows.includes(node));
    }
    const anchor = header?.querySelector('.index, .col.index, [class*="index"]')
      || [...scope.querySelectorAll('.col, [class*="header"]')]
        .find(node => /^#?$/.test(String(node.textContent || '').trim()));
    if (!anchor) {
      debugLog('batch-select-all-anchor-missing', { scope: describeElement(scope) });
      return;
    }
    if (!batchSelectAll || !batchSelectAll.isConnected || batchSelectAll.parentElement !== anchor) {
      batchSelectAll?.remove();
      batchSelectAll = document.createElement('input');
      batchSelectAll.type = 'checkbox';
      batchSelectAll.className = 'soda-plugin-batch-checkbox soda-plugin-batch-select-all';
      batchSelectAll.setAttribute('data-soda-plugin-batch-select-all', '');
      batchSelectAll.setAttribute('aria-label', '\u5168\u9009\u5f53\u524d\u6b4c\u5355');
      batchSelectAll.addEventListener('click', event => {
        event.stopPropagation();
        rows.forEach(row => {
          const checkbox = row.querySelector('[data-soda-plugin-batch-checkbox]');
          if (checkbox) checkbox.checked = batchSelectAll.checked;
        });
        syncBatchDownloadControls();
      });
      anchor.prepend(batchSelectAll);
    }
    const selected = selectedBatchRows().length;
    batchSelectAll.checked = rows.length > 0 && selected === rows.length;
    batchSelectAll.indeterminate = selected > 0 && selected < rows.length;
  }

  function locatePlaylistOverflow(context) {
    const headingRect = context.heading.getBoundingClientRect();
    const candidates = [...context.scope.querySelectorAll('button, .button, [role="button"], [class*="more"], [class*="ellipsis"]')]
      .filter(node => !node.closest('.bottom-player, [class*="bottom-player"]'))
      .filter(node => node !== context.heading && !String(node.textContent || '').trim());
    return candidates.filter(node => {
      const rect = node.getBoundingClientRect();
      return rect.top >= headingRect.top - 28 && rect.top <= headingRect.bottom + 28 && rect.left > headingRect.right - 20;
    }).sort((left, right) => right.getBoundingClientRect().left - left.getBoundingClientRect().left)[0];
  }

  function createBatchButton(anchor) {
    const fallbackParent = batchContext?.heading?.parentElement;
    const insertionParent = anchor?.parentElement || fallbackParent;
    const insertionReference = anchor?.parentElement ? anchor : undefined;
    if (!insertionParent) return clearBatchControls();
    const anchorKey = anchor || insertionParent;
    if (batchDownloadButton && batchDownloadButton.isConnected && batchDownloadAnchor === anchorKey) return;
    batchDownloadButton?.remove();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'soda-plugin-batch-download-button';
    button.setAttribute('data-soda-plugin-batch-download', '');
    button.textContent = '\u6279\u91cf\u4e0b\u8f7d';
    button.disabled = true;
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      selectedBatchRows().forEach(row => {
        const playable = playableFromBatchRow(row);
        if (!playable) return;
        debugLog('batch-download-row', {
          row: describeElement(row),
          playable: summarizePlayable(playable),
        });
        const available = availableAudioQualityKeys(playable);
        const quality = state.batchMode === 'highest'
          ? bestAvailableAudioQuality(available) || state.quality
          : state.quality;
        startDownload(playable, row, { qualityOverride: quality });
        const checkbox = row.querySelector('[data-soda-plugin-batch-checkbox]');
        if (checkbox) checkbox.checked = false;
      });
      syncBatchDownloadControls();
    });
    if (insertionReference) insertionParent.insertBefore(button, insertionReference);
    else insertionParent.appendChild(button);
    batchDownloadButton = button;
    batchDownloadAnchor = anchorKey;
  }

  function syncBatchDownloadControls() {
    const context = locatePlaylistContext();
    if (!context) return clearBatchControls();
    if (batchContext && batchContext.scope !== context.scope) clearBatchControls();
    batchContext = context;
    context.rows.forEach(createCheckbox);
    createSelectAll(context.rows, context.scope);
    createBatchButton(locatePlaylistOverflow(context));
    const selected = selectedBatchRows().length;
    if (batchDownloadButton) {
      batchDownloadButton.disabled = selected === 0;
      batchDownloadButton.setAttribute('aria-disabled', selected === 0 ? 'true' : 'false');
    }
    debugLogThrottled('batch-controls-sync', {
      scope: describeElement(context.scope),
      rows: context.rows.length,
      selected,
      hasButton: Boolean(batchDownloadButton),
      buttonDisabled: batchDownloadButton?.disabled ?? true,
    }, 1400, 'batch-controls-sync');
  }
