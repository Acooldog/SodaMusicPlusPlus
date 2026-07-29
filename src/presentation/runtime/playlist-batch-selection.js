  function batchPlayableKey(playable) {
    if (!playable) return '';
    if (playable.key) return String(playable.key);
    const identity = playableIdentity(playable);
    if (identity) return `${playable.media_type || playable.type || 'track'}-${identity}`;
    const artists = (playable.artists || []).map(item => item?.name || '').join('/');
    return [playable.name, artists, playable.album?.name]
      .map(value => cleanSongText(value || '').toLowerCase())
      .join('|');
  }

  function playableFromMediaResource(resource) {
    const track = resource?.entity?.track
      || resource?.entity?.track_wrapper?.track
      || resource?.track
      || resource?.track_wrapper?.track;
    const resolved = unwrapPlayable(resource) || unwrapPlayable(track);
    if (!resolved) return undefined;
    const id = playableIdentity(resolved) || playableIdentity(track);
    const mediaType = resolved.media_type || track?.media_type || 'track';
    const type = mediaType === 'mv' || mediaType === 'ugc_video' ? 'video' : 'track';
    return {
      ...resolved,
      key: resolved.key || (id ? `${type}-${id}` : ''),
      type: resolved.type || type,
      track: resolved.track || track,
      id: resolved.id || id,
      vid: resolved.vid || track?.vid || id,
      media_type: mediaType,
      cover_url: resolved.cover_url || track?.album?.url_cover || track?.cover_url,
      artists: resolved.artists || track?.artists || [],
      album: resolved.album || track?.album,
      bit_rates: resolved.bit_rates || track?.bit_rates || [],
    };
  }

  function playlistBatchData(row) {
    const medias = componentProp(row, 'medias');
    const playHandler = componentProp(row, 'onPlay');
    const values = Array.isArray(medias) ? medias : [];
    const seen = new Set();
    const playables = [];
    for (const value of values) {
      const playable = playableFromMediaResource(value);
      const key = batchPlayableKey(playable);
      if (!playable || !key || seen.has(key)) continue;
      seen.add(key);
      playables.push(playable);
    }
    return { playables, playHandler };
  }

  function batchPlayableFromRow(row) {
    const playable = typeof playableFromBatchRow === 'function'
      ? playableFromBatchRow(row)
      : playableFromElement(row);
    if (!playable) return undefined;
    if (playable.key) return playable;
    const id = playableIdentity(playable);
    return id ? { ...playable, key: `${playable.type || 'track'}-${id}` } : playable;
  }

  function batchRowForPlayable(rows, playable) {
    const key = batchPlayableKey(playable);
    return rows.find(row => batchPlayableKey(batchPlayableFromRow(row)) === key);
  }

  function activePlaylistNavigationText() {
    return [...document.querySelectorAll('.nav-item.active, .nav-item.is-active, [role="tab"][aria-selected="true"]')]
      .map(node => String(node.textContent || '').trim()).join(' ');
  }

  function normalizedPlaylistText(node) {
    return String(node?.textContent || '').replace(/\s+/g, '').trim();
  }

  function findPlayAllHeading() {
    const matches = node => /^\u64ad\u653e\u5168\u90e8/.test(normalizedPlaylistText(node));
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
      return candidates.sort((left, right) => normalizedPlaylistText(left).length - normalizedPlaylistText(right).length)[0];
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
    if (!state.enabled || document.body.classList.contains('soda-plugin-download-page-open')) return undefined;
    const heading = findPlayAllHeading();
    if (!heading) {
      debugLogThrottled('batch-playlist-heading-missing', {
        navigation: activePlaylistNavigationText(),
      }, 1600, 'batch-playlist-heading-missing');
      return undefined;
    }
    const navigation = activePlaylistNavigationText();
    if (/(?:\u5386\u53f2\u64ad\u653e|\u63a8\u8350|\u542c\u6b4c\u6a21\u5f0f|\u641c\u7d22|\u4e0b\u8f7d\u5217\u8868)/.test(navigation)) return undefined;
    const page = heading.closest('.page') || document.querySelector('.page') || document.body;
    const isHeaderRow = row => {
      if (row.matches('.header, .table-header, [role="rowheader"], [class*="table-header"]')) return true;
      if (row.querySelector('[role="columnheader"]')) return true;
      const text = normalizedPlaylistText(row);
      return ['\u6b4c\u66f2', '\u6b4c\u624b', '\u4e13\u8f91', '\u65f6\u957f']
        .filter(label => text.includes(label)).length >= 3;
    };
    const trackRows = scope => [...scope.querySelectorAll('.row')].filter(row => (
      row.querySelector('.col.track') && !isHeaderRow(row)
        && !row.closest('.bottom-player, [class*="bottom-player"]')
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
    if (!rows.length) return undefined;
    const playlist = playlistBatchData(rows[0]);
    const playables = playlist.playables.length
      ? playlist.playables
      : rows.map(batchPlayableFromRow).filter(Boolean);
    debugLogThrottled('batch-playlist-data', {
      visibleRows: rows.length,
      totalPlayables: playables.length,
      hasNativePlayHandler: typeof playlist.playHandler === 'function',
    }, 1600, 'batch-playlist-data');
    return { heading, scope, rows, playables, playHandler: playlist.playHandler };
  }
