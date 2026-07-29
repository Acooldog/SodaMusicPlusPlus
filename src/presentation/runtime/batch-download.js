  let batchDownloadButton;
  let batchDownloadAnchor;
  let batchSelectAll;
  let batchToolbar;
  let batchContext;
  let batchSelectionScope;
  let batchSelectedKeys = new Set();

  function clearBatchControls() {
    if (batchToolbar?.isConnected && batchDownloadAnchor?.isConnected) {
      batchToolbar.parentElement?.insertBefore(batchDownloadAnchor, batchToolbar);
    }
    batchDownloadButton?.remove();
    batchSelectAll?.remove();
    batchToolbar?.remove();
    document.querySelectorAll('[data-soda-plugin-batch-checkbox]').forEach(node => node.remove());
    document.querySelectorAll('[data-soda-plugin-batch-select-cell]').forEach(node => node.remove());
    batchDownloadButton = undefined;
    batchDownloadAnchor = undefined;
    batchSelectAll = undefined;
    batchToolbar = undefined;
    batchContext = undefined;
  }

  function clearControlsOutsideScope(scope) {
    if (!scope) return;
    document.querySelectorAll(
      '[data-soda-plugin-batch-checkbox], [data-soda-plugin-batch-select-all], '
        + '[data-soda-plugin-batch-select-cell], [data-soda-plugin-batch-download]',
    ).forEach(node => {
      if (!scope.contains(node)) node.remove();
    });
  }

  function clearInvalidRowControls(context) {
    const validRows = new Set(context.rows);
    context.scope.querySelectorAll('[data-soda-plugin-batch-checkbox]').forEach(node => {
      const row = node.closest('.row');
      if (!row || !validRows.has(row)) node.remove();
    });
    context.scope.querySelectorAll('[data-soda-plugin-batch-select-cell]').forEach(node => {
      const row = node.closest('.row');
      const inBatchToolbar = batchDownloadButton?.isConnected
        && node.parentElement === batchDownloadButton.parentElement;
      if (!inBatchToolbar && (!row || !validRows.has(row))) node.remove();
    });
  }

  function rowChecked(row) {
    return batchSelectedKeys.has(batchPlayableKey(batchPlayableFromRow(row)));
  }

  function selectedBatchItems() {
    const context = batchContext;
    if (!context) return [];
    return context.playables
      .filter(playable => batchSelectedKeys.has(batchPlayableKey(playable)))
      .map(playable => ({
        playable,
        row: batchRowForPlayable(context.rows, playable),
      }));
  }

  function activateBatchPlayable(playable, context) {
    return async () => {
      const liveContext = locatePlaylistContext();
      const liveRow = batchRowForPlayable(liveContext?.rows || [], playable);
      const handler = liveContext?.playHandler
        || (liveRow ? componentProp(liveRow, 'onPlay') : undefined)
        || context?.playHandler;
      if (typeof handler !== 'function') return false;
      const target = liveContext?.heading || findPlayAllHeading() || document.body;
      debugLog('batch-native-play-handler', {
        playable: summarizePlayable(playable),
        liveRow: describeElement(liveRow),
      });
      await handler(playable, { target });
      return true;
    };
  }

  function ensureBatchSelectCell(container, anchor) {
    if (!container || !anchor) return undefined;
    let cell = container.querySelector(':scope > [data-soda-plugin-batch-select-cell]');
    if (!cell) {
      cell = document.createElement('div');
      cell.className = 'col soda-plugin-batch-select-cell';
      cell.setAttribute('data-soda-plugin-batch-select-cell', '');
      for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick']) {
        cell.addEventListener(type, event => event.stopPropagation());
      }
    }
    if (cell.parentElement !== container || cell.nextElementSibling !== anchor) {
      container.insertBefore(cell, anchor);
    }
    return cell;
  }

  function createCheckbox(row) {
    const anchor = row.querySelector('.col.index, .index, .col.pick') || row.firstElementChild;
    if (!anchor) return;
    const cell = ensureBatchSelectCell(row, anchor);
    if (!cell) return;
    const checkboxes = [...row.querySelectorAll('[data-soda-plugin-batch-checkbox]')];
    checkboxes.slice(1).forEach(node => node.remove());
    let checkbox = checkboxes[0];
    if (!checkbox) {
      checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'soda-plugin-batch-checkbox';
      checkbox.setAttribute('data-soda-plugin-batch-checkbox', '');
      checkbox.setAttribute('aria-label', '\u9009\u62e9\u6b4c\u66f2');
      checkbox.addEventListener('click', event => {
        event.stopPropagation();
        const key = batchPlayableKey(batchPlayableFromRow(row));
        if (key && checkbox.checked) batchSelectedKeys.add(key);
        else if (key) batchSelectedKeys.delete(key);
        debugLog('batch-checkbox-change', {
          checked: checkbox.checked,
          key,
          row: describeElement(row),
        });
      });
      checkbox.addEventListener('change', syncBatchDownloadControls);
    }
    if (checkbox.parentElement !== cell) cell.appendChild(checkbox);
    checkbox.checked = rowChecked(row);
  }

  function createSelectAll() {
    if (!batchToolbar?.isConnected || !batchDownloadButton?.isConnected) return;
    if (!batchSelectAll?.isConnected || batchSelectAll.previousElementSibling !== batchDownloadButton) {
      batchSelectAll?.remove();
      batchSelectAll = document.createElement('button');
      batchSelectAll.type = 'button';
      batchSelectAll.className = 'button soda-plugin-batch-select-all-button';
      batchSelectAll.setAttribute('data-soda-plugin-batch-select-all', '');
      batchSelectAll.textContent = '\u5168\u9009';
      batchSelectAll.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        (batchContext?.playables || []).forEach(playable => {
          batchSelectedKeys.add(batchPlayableKey(playable));
        });
        debugLog('batch-select-all-click', {
          visibleRows: batchContext?.rows?.length || 0,
          totalPlayables: batchContext?.playables?.length || 0,
        });
        syncBatchDownloadControls();
      });
      batchToolbar.insertBefore(
        batchSelectAll,
        batchDownloadButton.nextElementSibling,
      );
    }
  }

  function ensureBatchToolbar(anchor) {
    if (!anchor?.parentElement) return undefined;
    if (batchToolbar?.isConnected && batchToolbar.contains(anchor)) return batchToolbar;
    batchToolbar?.remove();
    const parent = anchor.parentElement;
    const toolbar = document.createElement('div');
    toolbar.className = 'soda-plugin-batch-toolbar';
    toolbar.setAttribute('data-soda-plugin-batch-toolbar', '');
    parent.insertBefore(toolbar, anchor);
    toolbar.appendChild(anchor);
    batchToolbar = toolbar;
    return toolbar;
  }

  function createBatchButton(context) {
    const anchor = context?.heading;
    if (!anchor?.parentElement) return clearBatchControls();
    const toolbar = ensureBatchToolbar(anchor);
    if (!toolbar) return clearBatchControls();
    if (batchDownloadButton?.isConnected && batchDownloadAnchor === anchor) return;
    batchDownloadButton?.remove();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button soda-plugin-batch-download-button';
    button.setAttribute('data-soda-plugin-batch-download', '');
    button.textContent = '\u6279\u91cf\u4e0b\u8f7d';
    button.setAttribute('aria-disabled', 'true');
    button.disabled = true;
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const context = batchContext;
      const items = selectedBatchItems();
      debugLog('batch-download-button-click', {
        selected: items.length,
        contextRows: batchContext?.rows?.length || 0,
        contextPlayables: batchContext?.playables?.length || 0,
        disabled: button.getAttribute('aria-disabled') === 'true',
      });
      if (!items.length) {
        showPluginToast('\u8bf7\u5148\u9009\u62e9\u8981\u4e0b\u8f7d\u7684\u6b4c\u66f2');
        return;
      }
      let started = 0;
      items.forEach(({ playable, row }) => {
        debugLog('batch-download-row', {
          row: describeElement(row),
          playable: summarizePlayable(playable),
        });
        const available = availableAudioQualityKeys(playable);
        const quality = state.batchMode === 'dom'
          ? 'dom_adaptive'
          : (state.batchMode === 'highest'
            ? bestAvailableAudioQuality(available) || state.quality
            : state.batchQuality);
        Promise.resolve(startDownload(playable, row, {
          qualityOverride: quality,
          activate: activateBatchPlayable(playable, context),
        })).catch(error => {
          debugLog('batch-download-error', { title: playable.name || '', message: error?.message || String(error) });
        });
        debugLog('batch-download-queued', { title: playable.name || '', quality });
        started += 1;
        batchSelectedKeys.delete(batchPlayableKey(playable));
      });
      if (!started && items.length) showPluginToast('\u672a\u80fd\u8bc6\u5f53\u524d\u6b4c\u66f2');
      if (started) {
        showPluginToast(`\u5df2\u52a0\u5165\u6279\u91cf\u4e0b\u8f7d\uff1a${started}\u9996`, true);
        debugLog('batch-download-enqueue-summary', { started, selected: items.length });
      }
      syncBatchDownloadControls();
    });
    toolbar.insertBefore(button, anchor.nextElementSibling);
    batchDownloadButton = button;
    batchDownloadAnchor = anchor;
  }

  function syncBatchDownloadControls() {
    const context = locatePlaylistContext();
    if (!context) return clearBatchControls();
    if (batchSelectionScope && batchSelectionScope !== context.scope) {
      batchSelectedKeys = new Set();
      clearBatchControls();
    }
    batchSelectionScope = context.scope;
    batchContext = context;
    clearControlsOutsideScope(context.scope);
    clearInvalidRowControls(context);
    context.rows.forEach(createCheckbox);
    createBatchButton(context);
    createSelectAll();
    const selected = selectedBatchItems().length;
    if (batchDownloadButton) {
      batchDownloadButton.disabled = selected === 0;
      batchDownloadButton.setAttribute('aria-disabled', selected === 0 ? 'true' : 'false');
    }
    debugLogThrottled('batch-controls-sync', {
      scope: describeElement(context.scope),
      rows: context.rows.length,
      playables: context.playables.length,
      selected,
      hasButton: Boolean(batchDownloadButton),
      buttonDisabled: batchDownloadButton?.disabled ?? true,
    }, 1400, 'batch-controls-sync');
  }
