  function lyricsPlayerElements() {
    return [...document.querySelectorAll('.bottom-player, [class*="bottom-player"]')]
      .filter(player => {
        const rect = player.getBoundingClientRect();
        const style = window.getComputedStyle(player);
        return rect.width > 320 && rect.height > 40
          && style.display !== 'none' && style.visibility !== 'hidden';
      });
  }

  function lyricsPlayerPlayable(player) {
    const current = playableFromElement(player);
    return (current?.id || current?.cover_url || current?.coverUrl) ? current : (lastPlayable || current);
  }

  function removeLyricsPlayerMirror(player) {
    player?.querySelector('[data-soda-plugin-lyrics-player-mirror]')?.remove();
  }

  function createLyricsPlayerMirror(player, playable) {
    if (!player || !playable) return;
    const mirror = document.createElement('div');
    mirror.className = 'track soda-plugin-lyrics-player-mirror';
    mirror.setAttribute('data-soda-plugin-lyrics-player-mirror', '');
    const cover = document.createElement('div');
    cover.className = 'cover';
    const image = document.createElement('img');
    image.className = 'image';
    image.alt = '';
    const imageSource = coverUrl(playable, 96);
    if (imageSource) image.src = imageSource;
    cover.appendChild(image);
    const info = document.createElement('div');
    info.className = 'info-controls-container';
    const line = document.createElement('div');
    line.className = 'info';
    const title = document.createElement('span');
    title.className = 'title';
    title.textContent = cleanSongText(playable.name || '\u672a\u77e5\u6b4c\u66f2');
    const separator = document.createElement('span');
    separator.className = 'separator';
    const artist = document.createElement('span');
    artist.className = 'desc';
    artist.textContent = (playable.artists || []).map(item => cleanSongText(item?.name)).filter(Boolean).join(', ');
    line.append(title, separator, artist);
    info.appendChild(line);
    mirror.append(cover, info);
    player.appendChild(mirror);
    debugLog('lyrics-player-track-mirror', {
      player: describeElement(player),
      playable: summarizePlayable(playable),
      cover: Boolean(imageSource),
    });
  }

  function syncLyricsPlayerLayout() {
    const expanded = Boolean(visibleLyricsHost()) && !visualFullscreenTarget;
    lyricsPlayerElements().forEach(player => {
      player.classList.toggle('soda-plugin-lyrics-player-expanded', expanded);
      const nativeTrack = [...player.querySelectorAll('.track')]
        .find(node => !node.hasAttribute('data-soda-plugin-lyrics-player-mirror'));
      const mirror = player.querySelector('[data-soda-plugin-lyrics-player-mirror]');
      if (!expanded || nativeTrack) {
        removeLyricsPlayerMirror(player);
        return;
      }
      if (!mirror) createLyricsPlayerMirror(player, lyricsPlayerPlayable(player));
    });
  }
