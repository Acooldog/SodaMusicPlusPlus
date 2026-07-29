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

function nativePlayerCoverTarget(allowHidden = false) {
  const player = nativePlayerElement();
  if (!player) return undefined;
  const image = [...player.querySelectorAll('img[src], img[currentSrc]')]
    .filter(node => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return allowHidden || (rect.width >= 28 && rect.height >= 28
        && style.display !== 'none' && style.visibility !== 'hidden');
    })
    .sort((left, right) => left.getBoundingClientRect().left - right.getBoundingClientRect().left)[0];
  return image?.closest('button, [role="button"], [class*="cover"]') || image;
}

async function leaveNativeLyricsPage() {
  if (!visibleLyricsHost()) return true;
  const target = nativePlayerCoverTarget(true);
  if (!target) return false;
  debugLog('native-lyrics-leave-click', { target: describeElement(target) });
  target.click();
  for (let attempt = 0; attempt < 15; attempt += 1) {
    await delay(100);
    if (!visibleLyricsHost()) {
      debugLog('native-lyrics-leave-confirmed', { attempt: attempt + 1 });
      return true;
    }
  }
  debugLog('native-lyrics-leave-timeout', { target: describeElement(target) });
  return false;
}

async function enterNativeLyricsPage() {
  if (visibleLyricsHost()) return true;
  const target = nativePlayerCoverTarget();
  if (!target) {
    debugLog('native-lyrics-enter-unavailable', { player: describeElement(nativePlayerElement()) });
    return false;
  }
  debugLog('native-lyrics-enter-click', { target: describeElement(target) });
  target.click();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await delay(100);
    if (visibleLyricsHost()) {
      debugLog('native-lyrics-enter-confirmed', { attempt: attempt + 1 });
      return true;
    }
  }
  debugLog('native-lyrics-enter-timeout', { target: describeElement(target) });
  return false;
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

function nativeQualityFromDom() {
  const player = nativePlayerElement();
  if (!player) return '';
  const labels = new Set(Object.keys(qualityLabels));
  const candidates = [...player.querySelectorAll('button, [role="button"], span, div')]
    .map(node => ({
      node,
      text: cleanSongText(node.textContent || '').replace(/\s+/g, ''),
      rect: node.getBoundingClientRect(),
    }))
    .filter(item => item.text && item.rect.width > 0 && item.rect.height > 0)
    .map(item => ({ ...item, quality: normalizeAudioQuality(item.text) }))
    .filter(item => labels.has(item.quality));
  const effect = [...player.querySelectorAll('button, [role="button"], span, div')]
    .map(node => ({ node, text: cleanSongText(node.textContent || '').replace(/\s+/g, ''), rect: node.getBoundingClientRect() }))
    .filter(item => item.text === '\u97f3\u6548' && item.rect.width > 0 && item.rect.height > 0)
    .sort((left, right) => left.rect.width - right.rect.width)[0];
  const ordered = effect
    ? candidates.filter(item => item.rect.right <= effect.rect.left + 8)
      .sort((left, right) => Math.abs(effect.rect.left - left.rect.right) - Math.abs(effect.rect.left - right.rect.right))
    : candidates.sort((left, right) => right.rect.left - left.rect.left);
  const selected = ordered[0];
  debugLog('native-quality-dom-read', {
    quality: selected?.quality || '',
    label: selected?.text || '',
    effect: describeElement(effect?.node),
    candidateCount: candidates.length,
  });
  return selected?.quality || '';
}

function resolveNativePlaybackRow(playable, row) {
  if (row?.isConnected) return row;
  const expectedTitle = nativePlaybackTitle(playable?.name);
  if (!expectedTitle) return row;
  return [...document.querySelectorAll('.row')].find(candidate => {
    if (!candidate.querySelector('.col.track')) return false;
    const title = candidate.querySelector('.col.track .name, .col.track [class*="name"], .col.track')?.textContent;
    return nativePlaybackTitleMatches(expectedTitle, title);
  }) || row;
}

function nativePlaybackIsPlaying() {
  const activeAudio = [...document.querySelectorAll('audio')]
    .find(audio => !audio.paused && !audio.ended);
  if (activeAudio) return true;
  const player = nativePlayerElement();
  if (!player) return false;
  return [...player.querySelectorAll('button, [role="button"]')].some(node => {
    const label = `${node.getAttribute('aria-label') || ''} ${node.getAttribute('title') || ''}`;
    return /\u6682\u505c|pause/i.test(label);
  });
}

async function resumeNativePlayback(activate) {
  if (nativePlaybackIsPlaying()) return true;
  const player = nativePlayerElement();
  const button = [...(player?.querySelectorAll('button, [role="button"]') || [])].find(node => {
    const label = `${node.getAttribute('aria-label') || ''} ${node.getAttribute('title') || ''} ${node.textContent || ''}`;
    return /\u64ad\u653e|play/i.test(label) && !/\u64ad\u653e\u5168\u90e8/i.test(label);
  });
  if (button) {
    debugLog('native-player-resume-click', { target: describeElement(button) });
    button.click();
  }
  for (let attempt = 0; attempt < 12; attempt += 1) {
    await delay(100);
    if (nativePlaybackIsPlaying()) return true;
  }
  if (typeof activate === 'function') {
    debugLog('native-player-resume-handler');
    await activate();
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await delay(100);
      if (nativePlaybackIsPlaying()) return true;
    }
  }
  return false;
}

async function activateNativePlayback(playable, row, options = {}) {
  if (!row?.isConnected && visibleLyricsHost()) await leaveNativeLyricsPage();
  row = resolveNativePlaybackRow(playable, row);
  const activate = options.activate || (row ? async () => {
    dispatchNativeHover(row);
    const target = nativePlayCandidates(row)[0] || row.querySelector('.col.track, .track') || row;
    target.click();
    return true;
  } : undefined);
  const expectedTitle = cleanSongText(playable?.name || '');
  const before = nativeCurrentPlayable(expectedTitle);
  const beforeTitle = cleanSongText(before?.name || '');
  if (nativePlaybackTitleMatches(expectedTitle, beforeTitle)) {
    const resumed = await resumeNativePlayback(activate);
    debugLog('native-player-already-active', {
      expectedTitle,
      current: summarizePlayable(before),
      resumed,
    });
    return before;
  }
  if (typeof options.activate === 'function') {
    try {
      await activate();
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await delay(120);
        const current = nativeCurrentPlayable(expectedTitle);
        if (!nativePlaybackTitleMatches(expectedTitle, current?.name)) continue;
        await resumeNativePlayback(activate);
        debugLog('native-player-handler-confirmed', {
          attempt: attempt + 1,
          current: summarizePlayable(current),
        });
        return current;
      }
    } catch (error) {
      debugLog('native-player-handler-error', { message: error?.message || String(error) });
    }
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
      await resumeNativePlayback(activate);
      debugLog('native-player-confirmed', { current: summarizePlayable(current), dispatched });
      return current;
    }
  }

  for (let attempt = 0; attempt < 16; attempt += 1) {
    await delay(350);
    const current = nativeCurrentPlayable(expectedTitle);
    if (nativePlaybackTitleMatches(expectedTitle, current?.name)) {
      await resumeNativePlayback(activate);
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

async function prepareNativeCache(playable, row, quality, options = {}) {
  const startedAt = Date.now();
  debugLog('native-cache-start', { playable: summarizePlayable(playable), row: describeElement(row), quality });
  const current = await activateNativePlayback(playable, row, options);
  const playerConfirmed = Boolean(current && nativePlaybackTitleMatches(playable.name, current.name));
  if (current && playableIdentity(current)) Object.assign(playable, current);
  const adaptive = quality === 'dom_adaptive';
  const resolvedQuality = adaptive ? nativeQualityFromDom() || 'highest' : quality;
  if (!adaptive) requestNativeQuality(resolvedQuality);
  await delay(500);
  await enterNativeLyricsPage();
  requestNativeCacheResume(playable);
  await delay(2500);
  requestNativeCacheResume(playable);
  debugLog('native-cache-quality-result', {
    trackId: playableIdentity(playable),
    quality: resolvedQuality,
    selected: true,
    mode: adaptive ? 'native-player-dom-quality' : 'native-player-set-quality',
  });
  await delay(1500);
  debugLog('native-cache-ready', {
    title: cleanSongText(playable.name),
    quality: resolvedQuality,
    elapsedMs: Date.now() - startedAt,
    playerConfirmed,
  });
  return { quality: resolvedQuality };
}
