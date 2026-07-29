  let batchDownloadButton;
  let batchDownloadAnchor;
  let batchSelectAll;
  let batchContext;

  function clearBatchControls() {
    batchDownloadButton?.remove();
    batchSelectAll?.remove();
    document.querySelectorAll('[data-soda-plugin-batch-checkbox]').forEach(node => node.remove());
    document.querySelectorAll('[data-soda-plugin-batch-select-cell]').forEach(node => node.remove());
    batchDownloadButton = undefined;
    batchDownloadAnchor = undefined;
    batchSelectAll = undefined;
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

  function activeNavigationText() {
    return [...document.querySelectorAll('.nav-item.active, .nav-item.is-active, [role="tab"][aria-selected="true"]')]
      .map(node => String(node.textContent || '').trim()).join(' ');
  }

  function normalizedNodeText(node) {
    return String(node?.textContent || '').replace(/\s+/g, '').trim();
  }

  function findPlayAllHeading() {
    const matches = node => /^\u64ad\u653e\u5168\u90e8/.test(normalizedNodeText(node));
    const visible = node => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0
        && style.display !== 'none' && style.visibility !== 'hidden';
    };
    const candidates = [...document.querySelectorAll(
      'button, .button, [role="button"], [class], [data-testid], [aria-label]',
    )].filter(node => matches(node)
      && visible(node)
      && !node.closest('.bottom-player, [class*="bottom-player"]'));
    if (candidates.length) {
      return candidates.sort((left, right) => normalizedNodeText(left).length - normalizedNodeText(right).length)[0];
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (!matches(parent)) continue;
      let node = parent;
      for (let depth = 0; node && depth < 6; depth += 1, node = node.parentElement) {
        if (visible(node) && (node.matches('button, [role="button"], .button') || node.querySelector('.row .col.track'))) {
          return node;
        }
      }
    }
    return undefined;
  }

  function locatePlaylistContext() {
    if (!state.enabled) return undefined;
    if (document.body.classList.contains('soda-plugin-download-page-open')) return undefined;
    const heading = findPlayAllHeading();
    if (!heading) {
      debugLogThrottled('batch-playlist-heading-missing', {
        navigation: activeNavigationText(),
      }, 1600, 'batch-playlist-heading-missing');
      return undefined;
    }
    const navigation = activeNavigationText();
    if (/(?:\u5386\u53f2\u64ad\u653e|\u63a8\u8350|\u542c\u6b4c\u6a21\u5f0f|\u641c\u7d22|\u4e0b\u8f7d\u5217\u8868)/.test(navigation)) return undefined;
    const page = heading.closest('.page') || document.querySelector('.page') || document.body;
    const trackRows = scope => [...scope.querySelectorAll('.row')].filter(row => (
      row.querySelector('.col.track') && !row.closest('.bottom-player, [class*="bottom-player"]')
    ));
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
    const rows = trackRows(scope);
    if (!rows.length) {
      debugLogThrottled('batch-playlist-rows-missing', {
        heading: describeElement(heading),
        scope: describeElement(scope),
      }, 1600, 'batch-playlist-rows-missing');
      return undefined;
    }
    return { heading, scope, rows };
  }

  function rowChecked(row) {
    return row.querySelector('[data-soda-plugin-batch-checkbox]')?.checked === true;
  }

  function selectedBatchRows() {
    return (batchContext?.rows || []).filter(rowChecked);
  }

  function ensureBatchSelectCell(container, anchor) {
    if (!container || !anchor) return undefined;
    let cell = container.querySelector(':scope > [data-soda-plugin-batch-select-cell]');
    if (!cell) {
      cell = document.createElement('div');
      cell.className = 'col soda-plugin-batch-select-cell';
      cell.setAttribute('data-soda-plugin-batch-select-cell', '');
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
        debugLog('batch-checkbox-change', {
          checked: checkbox.checked,
          row: describeElement(row),
        });
      });
      checkbox.addEventListener('change', syncBatchDownloadControls);
    }
    if (checkbox.parentElement !== cell) cell.appendChild(checkbox);
  }

  function createSelectAll(rows, scope) {
    let header = [...scope.querySelectorAll('.header, .table-header, .row')]
      .find(node => /歌曲|歌手|专辑|时长/.test(String(node.textContent || '')) && !rows.includes(node));
    if (!header) {
      header = [...scope.querySelectorAll('.header, .table-header, .row')]
        .find(node => /\u6b4c\u66f2|\u6b4c\u624b|\u4e13\u8f91|\u65f6\u957f/.test(String(node.textContent || '')) && !rows.includes(node));
    }
    const nativeHeader = scope.querySelector('.row.header, .table-header');
    if (nativeHeader) header = nativeHeader;
    const anchor = batchDownloadButton
      || header?.querySelector('.col.index, .index, .col.pick, [class*="index"]')
      || [...scope.querySelectorAll('.col, [class*="header"]')]
        .find(node => /^#?$/.test(String(node.textContent || '').trim()));
    if (!anchor) {
      debugLog('batch-select-all-anchor-missing', { scope: describeElement(scope) });
      return;
    }
    if (!header) header = anchor.closest('.row, .header, .table-header') || anchor.parentElement;
    const container = anchor === batchDownloadButton
      ? anchor.parentElement
      : anchor.closest('.row, .header, .table-header') || header;
    const cell = ensureBatchSelectCell(container, anchor);
    if (!cell) return;
    const selectAllNodes = [...scope.querySelectorAll('[data-soda-plugin-batch-select-all]')];
    const existingSelectAll = selectAllNodes.find(node => node.parentElement === cell) || selectAllNodes[0];
    selectAllNodes.forEach(node => {
      if (node !== existingSelectAll) node.remove();
    });
    if (existingSelectAll && existingSelectAll.parentElement !== cell) cell.appendChild(existingSelectAll);
    if (existingSelectAll) batchSelectAll = existingSelectAll;
    if (!batchSelectAll || !batchSelectAll.isConnected || batchSelectAll.parentElement !== cell) {
      batchSelectAll?.remove();
      batchSelectAll = container.querySelector('[data-soda-plugin-batch-select-all]') || document.createElement('input');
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
      cell.appendChild(batchSelectAll);
    }
    const selected = selectedBatchRows().length;
    batchSelectAll.checked = rows.length > 0 && selected === rows.length;
    batchSelectAll.indeterminate = selected > 0 && selected < rows.length;
  }

  function locatePlaylistOverflow(context) {
    const headingRect = context.heading.getBoundingClientRect();
    const candidates = [...context.scope.querySelectorAll('button, .button, [role="button"], [class*="more"], [class*="ellipsis"]')]
      .filter(node => !node.closest('.bottom-player, [class*="bottom-player"]'))
      .filter(node => node !== context.heading)
      .filter(node => !String(node.textContent || '').trim());
    return candidates.filter(node => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0
        && rect.top >= headingRect.top - 28
        && rect.top <= headingRect.bottom + 28
        && rect.left > headingRect.right - 20;
    }).sort((left, right) => left.getBoundingClientRect().left - right.getBoundingClientRect().left)[0];
  }

  function createBatchButton(anchor, context) {
    if (!anchor) return clearBatchControls();
    if (batchDownloadButton && batchDownloadButton.isConnected && batchDownloadAnchor === anchor) return;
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
      const rows = selectedBatchRows();
      debugLog('batch-download-button-click', {
        rows: rows.length,
        contextRows: batchContext?.rows?.length || 0,
        disabled: button.getAttribute('aria-disabled') === 'true',
      });
      if (!rows.length) {
        showPluginToast('\u8bf7\u5148\u9009\u62e9\u8981\u4e0b\u8f7d\u7684\u6b4c\u66f2');
        return;
      }
      let started = 0;
      rows.forEach(row => {
        const playable = typeof playableFromBatchRow === 'function'
          ? playableFromBatchRow(row)
          : playableFromElement(row);
        if (!playable) {
          debugLog('batch-row-unidentified-on-click', { row: describeElement(row) });
          return;
        }
        debugLog('batch-download-row', {
          row: describeElement(row),
          playable: summarizePlayable(playable),
        });
        const available = availableAudioQualityKeys(playable);
        const quality = state.batchMode === 'highest'
          ? bestAvailableAudioQuality(available) || state.quality
          : state.quality;
        Promise.resolve(startDownload(playable, row, { qualityOverride: quality })).catch(error => {
          debugLog('batch-download-error', { title: playable.name || '', message: error?.message || String(error) });
        });
        debugLog('batch-download-queued', { title: playable.name || '', quality });
        started += 1;
        const checkbox = row.querySelector('[data-soda-plugin-batch-checkbox]');
        if (checkbox) checkbox.checked = false;
      });
      if (!started && rows.length) showPluginToast('\u672a\u80fd\u8bc6\u5f53\u524d\u6b4c\u66f2');
      if (started) {
        showPluginToast(`\u5df2\u52a0\u5165\u6279\u91cf\u4e0b\u8f7d\uff1a${started}\u9996`, true);
        debugLog('batch-download-enqueue-summary', { started, selected: rows.length });
      }
      syncBatchDownloadControls();
    });
    if (anchor === context.heading) {
      anchor.parentElement?.insertBefore(button, anchor.nextElementSibling);
    } else {
      anchor.parentElement?.insertBefore(button, anchor);
    }
    batchDownloadButton = button;
    batchDownloadAnchor = anchor;
  }

  function syncBatchDownloadControls() {
    const context = locatePlaylistContext();
    if (!context) return clearBatchControls();
    if (batchContext && batchContext.scope !== context.scope) clearBatchControls();
    batchContext = context;
    clearControlsOutsideScope(context.scope);
    clearInvalidRowControls(context);
    context.rows.forEach(createCheckbox);
    createBatchButton(locatePlaylistOverflow(context) || context.heading, context);
    createSelectAll(context.rows, context.scope);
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
