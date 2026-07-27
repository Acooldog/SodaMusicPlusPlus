  function showPluginToast(message, success = false) {
    if (showNativeToast(message, success)) return;
    const old = document.querySelector('[data-soda-plugin-toast]');
    if (old) old.remove();
    const container = document.createElement('div');
    container.className = 'toast-container';
    container.setAttribute('data-soda-plugin-toast', '');
    const toast = document.createElement('div');
    toast.className = 'toast';
    if (success) {
      const icon = document.createElement('div');
      icon.className = 'toast-icon soda-plugin-toast-icon';
      icon.textContent = '\u2713';
      toast.appendChild(icon);
    }
    const text = document.createElement('div');
    text.className = 'toast-text';
    text.textContent = message;
    toast.appendChild(text);
    container.appendChild(toast);
    document.body.appendChild(container);
    window.setTimeout(() => container.remove(), 4000);
  }

  function findInstance(element) {
    let cursor = element;
    const seen = new Set();
    while (cursor) {
      let instance = cursor.__vueParentComponent;
      while (instance && !seen.has(instance)) {
        seen.add(instance);
        yieldInstance.instances.push(instance);
        instance = instance.parent;
      }
      cursor = cursor.parentElement;
    }
    return yieldInstance.instances;
  }

  const yieldInstance = { instances: [] };
  function componentProp(element, key) {
    yieldInstance.instances = [];
    for (const instance of findInstance(element)) {
      if (instance.props && instance.props[key] !== undefined) return instance.props[key];
      if (instance.setupState && instance.setupState[key] !== undefined) return instance.setupState[key];
    }
    return undefined;
  }

  function componentPlayable(element) {
    yieldInstance.instances = [];
    for (const instance of findInstance(element)) {
      const candidates = [instance.props, instance.setupState, instance.ctx];
      for (const candidate of candidates) {
        const possible = [
          candidate,
          candidate?.playable,
          candidate?.currentPlayable,
          candidate?.track,
          candidate?.song,
          candidate?.item,
          candidate?.data,
          candidate?.music,
          candidate?.media,
          candidate?.entity,
          candidate?.resource,
          candidate?.currentTrack,
        ];
        for (const value of possible) {
          const resolved = unwrapPlayable(value);
          if (resolved) return resolved;
        }
      }
    }
    return undefined;
  }

  const playableIdentityKeys = [
    'id', 'track_id', 'trackId', 'song_id', 'songId', 'media_id', 'mediaId',
    'resource_id', 'resourceId', 'vid', 'video_id', 'videoId',
  ];

  function playableIdentity(value) {
    if (!value || typeof value !== 'object') return '';
    for (const key of playableIdentityKeys) {
      const candidate = value[key];
      if (candidate !== undefined && candidate !== null && String(candidate).trim()) {
        return String(candidate).trim();
      }
    }
    return '';
  }

  function normalizePlayableIdentity(value) {
    const id = playableIdentity(value);
    if (!id) return value;
    if (String(value.id || '').trim()) return value;
    return { ...value, id, vid: value.vid || id };
  }

  function unwrapPlayable(value, seen = new Set(), depth = 0) {
    const resolved = value?.value && typeof value.value === 'object' ? value.value : value;
    if (!resolved || typeof resolved !== 'object' || seen.has(resolved) || depth > 4) return undefined;
    if (typeof Element !== 'undefined' && resolved instanceof Element) return undefined;
    seen.add(resolved);
    const hasPlayableMetadata = resolved.name || resolved.media_type || resolved.artists || resolved.album
      || resolved.cover_url || resolved.bit_rates || resolved.duration !== undefined;
    if (playableIdentity(resolved) && hasPlayableMetadata) return normalizePlayableIdentity(resolved);
    for (const key of ['playable', 'currentPlayable', 'track', 'song', 'item', 'data', 'music', 'media', 'entity', 'resource', 'currentTrack']) {
      const candidate = unwrapPlayable(resolved[key], seen, depth + 1);
      if (candidate) return candidate;
    }
    return undefined;
  }

  function summarizePlayable(playable) {
    if (!playable || typeof playable !== 'object') return undefined;
    const nested = playable.track || playable.song || playable.media || playable.resource;
    const id = playableIdentity(playable) || playableIdentity(nested);
    return {
      id,
      name: playable.name || nested?.name || '',
      mediaType: playable.media_type || playable.type || nested?.media_type || '',
      artists: Array.isArray(playable.artists)
        ? playable.artists.map(item => item?.name).filter(Boolean).slice(0, 3)
        : [],
      album: playable.album?.name || nested?.album?.name || '',
      bitRates: Array.isArray(playable.bit_rates) ? playable.bit_rates.map(item => item?.quality).filter(Boolean) : [],
    };
  }

  function describeElement(element) {
    if (!element) return undefined;
    const data = {};
    for (const attribute of element.attributes || []) {
      if (/^data-(track|media|playable|song|resource)-id$/i.test(attribute.name)) data[attribute.name] = attribute.value;
    }
    return {
      tag: element.tagName?.toLowerCase() || '',
      className: String(element.className || ''),
      text: String(element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120),
      data,
    };
  }

  function vueSnapshot(element) {
    return findInstance(element).slice(0, 12).map(instance => ({
      name: instance.type?.name || instance.type?.__name || '',
      props: Object.keys(instance.props || {}).slice(0, 32),
      setup: Object.keys(instance.setupState || {}).slice(0, 32),
    }));
  }

  function playableFromAttributes(element) {
    if (!element || typeof element.getAttribute !== 'function') return undefined;
    let cursor = element;
    for (let depth = 0; cursor && depth < 8; depth += 1, cursor = cursor.parentElement) {
      const id = ['data-track-id', 'data-playable-id', 'data-media-id', 'data-song-id', 'data-resource-id', 'data-id']
        .map(attribute => cursor.getAttribute(attribute))
        .find(value => value);
      if (!id) continue;
      const row = cursor.closest('.row');
      return {
        id,
        vid: id,
        media_type: 'track',
        name: cleanSongText(row?.querySelector('.col.track')?.textContent || ''),
        artists: [],
        album: { name: cleanSongText(row?.querySelector('.col.album')?.textContent || '') },
      };
    }
    return undefined;
  }
