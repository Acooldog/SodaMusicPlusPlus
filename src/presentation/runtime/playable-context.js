  function rowColumnText(row, column) {
    const cell = row?.querySelector(`.col.${column}`);
    const value = cell?.querySelector('.ellipsis-text') || cell;
    return cleanSongText(value?.textContent || '');
  }

  function cleanSongText(value) {
    return String(value || '')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/\s*(?:SVIP|VIP)\s*$/i, '')
      .trim();
  }

  function rowCoverSource(row) {
    const image = row?.querySelector('img[src], img[currentSrc]');
    const source = image?.currentSrc || image?.src || '';
    return source ? { urls: [source] } : undefined;
  }

  function playableFromRow(row) {
    if (!row) return undefined;
    const identified = playableFromAttributes(row);
    const name = rowColumnText(row, 'track');
    if (!name) return undefined;
    const artist = rowColumnText(row, 'artist');
    const album = rowColumnText(row, 'album');
    return {
      id: identified?.id || '',
      vid: identified?.vid || identified?.id || '',
      media_type: 'track',
      name,
      artists: artist ? [{ name: artist }] : [],
      album: album ? { name: album } : undefined,
      cover_url: identified?.cover_url || rowCoverSource(row),
    };
  }

  function playableFromBatchRow(row) {
    if (!row) return undefined;
    const fallback = playableFromRow(row);
    const rowAttributePlayable = playableFromAttributes(row);
    const expectedId = playableIdentity(rowAttributePlayable);
    const expectedName = cleanSongText(fallback?.name || '');
    const candidates = [componentPlayable(row), rowAttributePlayable];
    [...row.querySelectorAll('button, [role="button"], [data-track-id], [data-playable-id]')]
      .slice(0, 16)
      .forEach(node => {
        candidates.push(playableFromAttributes(node), componentPlayable(node));
      });
    const identified = candidates
      .filter(candidate => candidate && playableIdentity(candidate) && cleanSongText(candidate.name))
      .filter(candidate => !expectedId || playableIdentity(candidate) === expectedId)
      .filter(candidate => {
        if (!expectedName) return true;
        const candidateName = cleanSongText(candidate.name);
        return candidateName === expectedName
          || candidateName.includes(expectedName)
          || expectedName.includes(candidateName);
      })
      .sort((left, right) => {
        const score = candidate => (
          (Array.isArray(candidate.bit_rates) ? 4 : 0)
          + (candidate.cover_url ? 2 : 0)
          + (candidate.lyrics || candidate.lyric ? 2 : 0)
          + (Array.isArray(candidate.artists) && candidate.artists.length ? 1 : 0)
          + (candidate.album ? 1 : 0)
        );
        return score(right) - score(left);
      })[0];
    if (identified) {
      return {
        ...identified,
        name: cleanSongText(identified.name) || fallback?.name || '',
        artists: identified.artists?.length ? identified.artists : fallback?.artists || [],
        album: identified.album || fallback?.album,
        cover_url: identified.cover_url || fallback?.cover_url,
      };
    }
    if (fallback?.name) return fallback;
    debugLog('batch-row-unidentified', {
      row: describeElement(row),
      vue: vueSnapshot(row),
    });
    return undefined;
  }

  function playableFromElement(element) {
    if (!element) return undefined;
    return unwrapPlayable(element)
      || componentPlayable(element)
      || playableFromAttributes(element)
      || playableFromRow(element)
      || playableFromPlayer(element);
  }

  function playerText(element, selectors) {
    for (const selector of selectors) {
      const node = element?.querySelector(selector);
      const text = String(node?.textContent || '').trim().replace(/\s+/g, ' ');
      if (text) return text;
    }
    return '';
  }

  function playableFromPlayer(element) {
    if (!element) return undefined;
    const name = playerText(element, [
      '.track .info .title',
      '.track .title',
      '.info .title',
      '.track [class*="title"]',
    ]);
    const artist = playerText(element, [
      '.track .info .desc',
      '.track .info .artist',
      '.track [class*="artist"]',
      '.track [class*="desc"]',
    ]);
    if (!name || /^(\u64ad\u653e|\u6682\u505c|\u4e0a\u4e00\u9996|\u4e0b\u4e00\u9996|\u97f3\u6548|\u6b4c\u8bcd|\u65e0\u635f|\u6781\u9ad8|Hi-Res)$/i.test(name)) {
      return undefined;
    }
    return {
      id: '',
      media_type: 'track',
      name,
      artists: artist ? [{ name: artist }] : [],
      album: undefined,
    };
  }

  function findOverflowButton(target) {
    let cursor = target;
    for (let depth = 0; cursor && depth < 8; depth += 1, cursor = cursor.parentElement) {
      const icon = String(componentProp(cursor, 'icon') || '').toLowerCase();
      const marker = `${icon} ${cursor.className} ${cursor.getAttribute('aria-label') || ''} ${cursor.getAttribute('title') || ''}`.toLowerCase();
      if (/(three[-_ ]?points|more|ellipsis|overflow|dot)/.test(marker)) return cursor;
    }
    return target?.closest('.button.icon, .button-icon, .more, [class*="more"], [aria-label*="\u66f4\u591a"], [title*="\u66f4\u591a"]');
  }

  function resolvePlayableContext() {
    const currentPlayer = lastMoreButton?.closest('.bottom-player, [class*="bottom-player"]')
      || document.querySelector('.bottom-player, [class*="bottom-player"]');
    const candidates = [
      [lastRow, 'song-row'],
      [currentPlayer, 'player'],
      [lastMoreButton, 'overflow-button'],
      [document.querySelector('.row.active'), 'active-row'],
      [lastPlayable, 'captured'],
    ];
    const playerElements = [...document.querySelectorAll('.bottom-player, [class*="bottom-player"]')].slice(0, 12);
    playerElements.forEach(element => candidates.push([element, 'player']));
    for (const [element, source] of candidates) {
      const captured = source === 'captured' && element?.name ? element : undefined;
      const playable = captured || playableFromElement(element);
      if (playable) return { playable, source, element };
    }
    return undefined;
  }

  function capturePlayable(event) {
    const target = event.target instanceof Element ? event.target : null;
    const button = findOverflowButton(target);
    const row = target?.closest('.row');
    const rowPlayable = playableFromElement(row);
    if (!button && !rowPlayable) return;
    if (!button) {
      lastRow = row;
      lastPlayable = rowPlayable;
      debugLog('row-click-context', { row: describeElement(row), playable: summarizePlayable(rowPlayable) });
      return;
    }
    const icon = String(componentProp(button, 'icon') || '').toLowerCase();
    const marker = `${icon} ${button.className} ${button.getAttribute('aria-label') || ''}`.toLowerCase();
    if (icon && !/(three|more|ellipsis|overflow|dot)/.test(marker)) return;
    const player = button.closest('.bottom-player, [class*="bottom-player"]');
    const playerPlayable = playableFromPlayer(player);
    const playable = rowPlayable || playableFromElement(button) || playerPlayable;
    lastPlayable = playable;
    lastMoreButton = button;
    lastRow = row;
    debugLog('overflow-click', {
      icon,
      button: describeElement(button),
      row: describeElement(row),
      player: describeElement(player),
      playable: summarizePlayable(playable),
      playerPlayable: summarizePlayable(playerPlayable),
      vue: vueSnapshot(button),
    });
    window.setTimeout(syncDownloadMenu, 0);
  }

  function syncDownloadMenu() {
    const existingItems = [...document.querySelectorAll(`[${menuMarker}]`)];
    if (!state.enabled) {
      existingItems.forEach(item => item.remove());
      return;
    }
    const nativeMenu = [...document.querySelectorAll('.popper-container .menu, .menu')].find(menu => {
      if (menu.hasAttribute(menuMarker)) return false;
      const text = menu.textContent || '';
      return text.includes('\u590d\u5236\u66f2\u540d')
        || text.includes('\u6b4c\u66f2\u4fe1\u606f\u53cd\u9988')
        || text.includes('\u4e3e\u62a5\u6b4c\u66f2');
    });
    const currentPlayer = lastMoreButton?.closest('.bottom-player, [class*="bottom-player"]');
    const playable = playableFromElement(lastRow) || playableFromElement(lastMoreButton)
      || playableFromPlayer(currentPlayer) || lastPlayable;
    const debugKey = `${state.enabled}:${Boolean(nativeMenu)}:${Boolean(playable)}`;
    if (debugKey !== lastMenuDebugKey) {
      lastMenuDebugKey = debugKey;
      debugLog('menu-sync', { enabled: state.enabled, hasMenu: Boolean(nativeMenu), hasPlayable: Boolean(playable) });
    }
    if (!nativeMenu) return;
    if (playable) lastPlayable = playable;
    if (nativeMenu.querySelector(`[${menuMarker}]`)) return;
    const item = document.createElement('div');
    item.className = 'menu-item soda-plugin-download-item';
    item.setAttribute(nativeMenuScope, '');
    item.setAttribute(menuMarker, '');
    const icon = document.createElement('div');
    icon.className = 'icon';
    icon.setAttribute(nativeMenuScope, '');
    const image = document.createElement('img');
    image.src = downloadIconUrl;
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    icon.appendChild(image);
    item.append(icon, document.createTextNode('\u4e0b\u8f7d\u97f3\u4e50'));
    item.addEventListener('click', () => {
      window.setTimeout(() => {
        const context = resolvePlayableContext();
        const selected = context?.playable;
        debugLog('download-click', {
          enabled: state.enabled,
          selected: summarizePlayable(selected),
          source: context?.source || '',
          button: describeElement(lastMoreButton),
          row: describeElement(lastRow),
        });
        if (!selected) {
          debugLog('playable-missing', {
            button: describeElement(lastMoreButton),
            row: describeElement(lastRow),
            buttonVue: vueSnapshot(lastMoreButton),
            rowVue: vueSnapshot(lastRow),
            activeRow: describeElement(document.querySelector('.row.active')),
          });
          showPluginToast('\u672a\u8bc6\u522b\u5f53\u524d\u6b4c\u66f2');
          return;
        }
        lastPlayable = selected;
        const selectedRow = context?.source === 'song-row'
          ? context.element
          : context?.element?.closest?.('.row') || null;
        startDownload(selected, selectedRow);
      }, 0);
    });
    const menuItems = [...nativeMenu.querySelectorAll('.menu-item')];
    const copyItem = menuItems.find(node => node.textContent.trim() === '\u590d\u5236\u66f2\u540d');
    const feedbackItem = menuItems.find(node => {
      const text = node.textContent.trim();
      return text === '\u6b4c\u66f2\u4fe1\u606f\u53cd\u9988' || text === '\u4e3e\u62a5\u6b4c\u66f2';
    });
    if (copyItem) copyItem.insertAdjacentElement('afterend', item);
    else if (feedbackItem) nativeMenu.insertBefore(item, feedbackItem);
    else nativeMenu.appendChild(item);
  }
