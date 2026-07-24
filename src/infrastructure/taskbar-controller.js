export function createTaskbarController(deps) {
  const state = {
    signature: '',
    windowHandle: undefined,
    originalTitle: '',
    coverSource: '',
  };

  function marker(element) {
    return [
      element?.className,
      element?.getAttribute?.('aria-label'),
      element?.getAttribute?.('title'),
      element?.getAttribute?.('data-testid'),
      element?.textContent,
    ].map(value => String(value || '')).join(' ').toLowerCase();
  }

  function getWindowHandle() {
    if (state.windowHandle
      && (typeof state.windowHandle.isDestroyed !== 'function' || !state.windowHandle.isDestroyed())) {
      return state.windowHandle;
    }
    const electron = deps.getNodeRuntime?.()?.electron;
    const candidates = [
      () => electron?.remote?.getCurrentWindow?.(),
      () => electron?.BrowserWindow?.getFocusedWindow?.(),
      () => electron?.BrowserWindow?.getAllWindows?.()?.[0],
      () => deps.window?.electronAPI?.getCurrentWindow?.(),
    ];
    for (const resolve of candidates) {
      try {
        const handle = resolve();
        if (handle && typeof handle.setThumbarButtons === 'function') {
          state.windowHandle = handle;
          return handle;
        }
      } catch (_) {}
    }
    return undefined;
  }

  function icon(svg) {
    const nativeImage = deps.getNodeRuntime?.()?.electron?.nativeImage;
    if (!nativeImage?.createFromDataURL) return undefined;
    try {
      return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${deps.window.btoa(svg)}`);
    } catch (_) {
      return undefined;
    }
  }

  function svg(kind, active = false) {
    const paths = {
      previous: '<path d="M7 4v16M19 5l-8 7 8 7z"/>',
      next: '<path d="M17 4v16M5 5l8 7-8 7z"/>',
      play: '<path d="M8 4l11 8-11 8z" fill="#f7f7f7" stroke="none"/>',
      pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="#f7f7f7" stroke="none"/>',
      heart: '<path d="M12 20S4 15.4 4 9.7C4 6.9 5.9 5 8.3 5c1.5 0 2.9.8 3.7 2 0.8-1.2 2.2-2 3.7-2C18.1 5 20 6.9 20 9.7 20 15.4 12 20 12 20z"/>',
    };
    const heart = kind === 'heart';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="${heart && active ? '#f04268' : 'none'}" stroke="#f7f7f7" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[kind] || paths.play}</svg>`;
  }

  function findControl(action, player) {
    const patterns = {
      previous: /previous|prev|skip[-_ ]?back|\u4e0a\u4e00\u9996|\u4e0a\u4e00\u66f2|\u4e0a\u4e00\u4e2a/i,
      next: /next|skip[-_ ]?forward|\u4e0b\u4e00\u9996|\u4e0b\u4e00\u66f2|\u4e0b\u4e00\u4e2a/i,
      toggle: /pause|play|\u6682\u505c|\u64ad\u653e/i,
      like: /like|favorite|heart|\u559c\u6b22|\u6536\u85cf|\u70b9\u8d5e/i,
    };
    const pattern = patterns[action];
    return pattern && player
      ? [...player.querySelectorAll('button, [role="button"], .button, .icon')]
        .filter(button => !button.closest('.soda-plugin'))
        .find(button => pattern.test(marker(button)))
      : undefined;
  }

  function clickControl(action) {
    const player = deps.document.querySelector('.bottom-player, [class*="bottom-player"]');
    const button = findControl(action, player);
    if (!button) {
      deps.debugLog('taskbar-control-missing', { action, player: deps.describeElement(player) });
      return false;
    }
    button.click();
    deps.debugLog('taskbar-control-click', { action, button: deps.describeElement(button) });
    return true;
  }

  function isLiked(player) {
    const button = findControl('like', player);
    return Boolean(button && (
      button.getAttribute('aria-pressed') === 'true'
      || button.classList.contains('active')
      || button.classList.contains('liked')
      || /filled|liked|active|selected|pink|red/i.test(marker(button))
    ));
  }

  async function updateCover(windowHandle, playable, source) {
    if (!source || source === state.coverSource) return;
    state.coverSource = source;
    try {
      const response = await deps.window.fetch(source, { cache: 'force-cache' });
      if (!response.ok) return;
      const blob = await response.blob();
      const reader = new deps.window.FileReader();
      const dataUrl = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const nativeImage = deps.getNodeRuntime?.()?.electron?.nativeImage;
      const overlay = nativeImage?.createFromDataURL?.(String(dataUrl));
      if (overlay && typeof windowHandle.setOverlayIcon === 'function') {
        windowHandle.setOverlayIcon(overlay, playable.name || '\u6b4c\u66f2\u5c01\u9762');
      }
    } catch (error) {
      deps.debugLog('taskbar-cover-error', { message: error?.message || String(error) });
    }
  }

  function sync() {
    const player = deps.document.querySelector('.bottom-player, [class*="bottom-player"]');
    const playable = deps.playableFromPlayer(player) || deps.getLastPlayable?.();
    const windowHandle = getWindowHandle();
    if (!windowHandle || !playable) {
      if (!windowHandle && state.signature !== 'unavailable') {
        state.signature = 'unavailable';
        deps.debugLog('taskbar-preview-unavailable', { reason: 'electron-window-api-missing' });
      }
      return;
    }
    const audio = deps.document.querySelector('audio');
    const playing = Boolean(audio && !audio.paused && !audio.ended)
      || Boolean(findControl('toggle', player)?.getAttribute('aria-label')?.match(/\u6682\u505c|pause/i))
      || /playing|playing-state|is-playing/i.test(marker(player));
    const liked = isLiked(player);
    const signature = `${playable.name}|${playing ? 'playing' : 'paused'}|${liked ? 'liked' : 'plain'}`;
    if (signature === state.signature) return;
    state.signature = signature;
    if (!state.originalTitle) state.originalTitle = deps.document.title || '\u6c7d\u6c34\u97f3\u4e50';
    try {
      windowHandle.setTitle?.(playable.name || state.originalTitle);
      const buttons = [
        { tooltip: '\u4e0a\u4e00\u9996', icon: icon(svg('previous')), click: () => clickControl('previous') },
        { tooltip: playing ? '\u6682\u505c' : '\u64ad\u653e', icon: icon(svg(playing ? 'pause' : 'play')), click: () => clickControl('toggle') },
        { tooltip: '\u4e0b\u4e00\u9996', icon: icon(svg('next')), click: () => clickControl('next') },
        { tooltip: liked ? '\u53d6\u6d88\u70b9\u8d5e' : '\u70b9\u8d5e', icon: icon(svg('heart', liked)), click: () => clickControl('like') },
      ].filter(button => button.icon);
      if (buttons.length === 4) windowHandle.setThumbarButtons(buttons);
      const playerImage = player?.querySelector('img[src], img[currentSrc]');
      const lastPlayable = deps.getLastPlayable?.();
      const matchingPlayable = lastPlayable
        && deps.cleanSongText(lastPlayable.name) === deps.cleanSongText(playable.name)
        ? lastPlayable : playable;
      const cover = deps.coverUrl(matchingPlayable, 256) || playerImage?.currentSrc || playerImage?.src;
      updateCover(windowHandle, playable, cover);
      deps.debugLog('taskbar-preview-sync', { title: playable.name, playing, liked, hasCover: Boolean(cover) });
    } catch (error) {
      deps.debugLog('taskbar-preview-error', { message: error?.message || String(error) });
    }
  }

  return { sync };
}
