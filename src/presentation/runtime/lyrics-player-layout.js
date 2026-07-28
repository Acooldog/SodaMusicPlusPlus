  function lyricsPlayerElements() {
    const selectors = document.querySelectorAll('.bottom-player').length
      ? '.bottom-player'
      : '[class*="bottom-player"]';
    return [...document.querySelectorAll(selectors)]
      .filter(player => {
        const rect = player.getBoundingClientRect();
        const style = window.getComputedStyle(player);
        return rect.width > 320 && rect.height > 40
          && style.display !== 'none' && style.visibility !== 'hidden';
      });
  }

  function syncLyricsPlayerLayout() {
    const expanded = Boolean(visibleLyricsHost()) && !visualFullscreenTarget;
    const players = lyricsPlayerElements();
    players.forEach(player => {
      player.classList.toggle('soda-plugin-lyrics-player-expanded', expanded);
    });
    debugLogThrottled('lyrics-player-layout-sync', {
      expanded,
      players: players.length,
      nativeTracks: document.querySelectorAll('.soda-plugin-lyrics-player-expanded .track').length,
    }, 1600, 'lyrics-player-layout-sync');
  }
