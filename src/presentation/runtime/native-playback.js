function nativePlaybackTitle(value) {
  return cleanSongText(value || '')
    .replace(/[\u3000\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

function nativePlaybackTitleMatches(expected, current) {
  const expectedKey = nativePlaybackTitle(expected);
  const currentKey = nativePlaybackTitle(current);
  return Boolean(expectedKey && currentKey && (
    expectedKey === currentKey
    || expectedKey.includes(currentKey)
    || currentKey.includes(expectedKey)
  ));
}

function nativePlayerElement() {
  return document.querySelector('.bottom-player, [class*="bottom-player"]');
}

function nativeCurrentPlayable(expectedTitle = '') {
  const player = nativePlayerElement();
  if (!player) return undefined;
  const component = componentPlayable(player);
  if (component && (!expectedTitle || nativePlaybackTitleMatches(expectedTitle, component.name))) {
    return component;
  }
  return playableFromPlayer(player) || component;
}

function dispatchNativeHover(node) {
  if (!node) return;
  for (const type of ['pointerover', 'mouseover', 'mousemove']) {
    try {
      const EventType = type.startsWith('pointer') ? window.PointerEvent : window.MouseEvent;
      node.dispatchEvent(new EventType(type, { bubbles: true, cancelable: true, view: window }));
    } catch (_) {}
  }
}

function nativePlayCandidates(row) {
  const nodes = [...(row?.querySelectorAll(
    '.index .play-button, .index [class*="play"], .track [class*="play"], '
    + '[aria-label*="播放"], [title*="播放"], [data-action*="play"], '
    + '[data-testid*="play"], .play-button',
  ) || [])];
  return nodes.filter(node => {
    if (node.matches('[data-soda-plugin-batch-checkbox], [data-soda-plugin-batch-download]')) return false;
    const label = `${node.getAttribute('aria-label') || ''} ${node.getAttribute('title') || ''} ${node.className || ''}`;
    if (/pause|暂停|stop/i.test(label)) return false;
    const style = window.getComputedStyle(node);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

async function activateNativePlayback(playable, row) {
  const expectedTitle = cleanSongText(playable?.name || '');
  const before = nativeCurrentPlayable(expectedTitle);
  const beforeTitle = cleanSongText(before?.name || '');
  if (nativePlaybackTitleMatches(expectedTitle, beforeTitle)) {
    debugLog('native-player-already-active', { expectedTitle, current: summarizePlayable(before) });
    return before;
  }
  if (!row || !expectedTitle) {
    const error = new Error('汽水未找到可播放的歌曲行');
    error.waiting = true;
    throw error;
  }

  dispatchNativeHover(row);
  dispatchNativeHover(row.querySelector('.col.track, .track, .col.index, .index'));
  await delay(80);
  const playButton = nativePlayCandidates(row)[0];
  const targets = playButton
    ? [playButton, row.querySelector('.col.track, .track'), row]
    : [row.querySelector('.col.track, .track'), row];
  let dispatched = false;
  for (const target of targets.filter(Boolean)) {
    debugLog('native-play-dispatch', {
      target: describeElement(target),
      expectedTitle,
      currentTitle: beforeTitle,
      hasPlayButton: Boolean(playButton),
    });
    try {
      target.click();
      dispatched = true;
    } catch (error) {
      debugLog('native-play-dispatch-error', { message: error?.message || String(error) });
    }
    await delay(220);
    const current = nativeCurrentPlayable(expectedTitle);
    if (nativePlaybackTitleMatches(expectedTitle, current?.name)) {
      debugLog('native-player-confirmed', { current: summarizePlayable(current), dispatched });
      return current;
    }
  }

  for (let attempt = 0; attempt < 16; attempt += 1) {
    await delay(350);
    const current = nativeCurrentPlayable(expectedTitle);
    if (nativePlaybackTitleMatches(expectedTitle, current?.name)) {
      debugLog('native-player-confirmed', { attempt: attempt + 1, current: summarizePlayable(current), dispatched });
      return current;
    }
  }
  const current = nativeCurrentPlayable(expectedTitle);
  debugLog('native-player-timeout', {
    expected: summarizePlayable(playable),
    current: summarizePlayable(current),
    dispatched,
    playButton: describeElement(playButton),
  });
  const error = new Error('汽水未切换到目标歌曲，未开始缓存');
  error.waiting = true;
  error.nativePlayback = true;
  throw error;
}

async function prepareNativeCache(playable, row, quality) {
  const startedAt = Date.now();
  debugLog('native-cache-start', { playable: summarizePlayable(playable), row: describeElement(row), quality });
  const current = await activateNativePlayback(playable, row);
  const playerConfirmed = Boolean(current && nativePlaybackTitleMatches(playable.name, current.name));
  if (current && playableIdentity(current)) Object.assign(playable, current);
  requestNativeQuality(quality);
  await delay(500);
  requestNativeCacheResume(playable);
  await delay(2500);
  requestNativeCacheResume(playable);
  debugLog('native-cache-quality-result', {
    trackId: playableIdentity(playable),
    quality,
    selected: true,
    mode: 'native-player-set-quality',
  });
  await delay(1500);
  debugLog('native-cache-ready', {
    title: cleanSongText(playable.name),
    quality,
    elapsedMs: Date.now() - startedAt,
    playerConfirmed,
  });
}
