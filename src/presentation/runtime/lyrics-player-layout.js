  function lyricsPlayerElements() {
    return [...document.querySelectorAll('.bottom-player, [class*="bottom-player"]')]
      .filter(player => {
        const rect = player.getBoundingClientRect();
        const style = window.getComputedStyle(player);
        return rect.width > 320 && rect.height > 40
          && style.display !== 'none'
          && style.visibility !== 'hidden';
      });
  }

  function syncLyricsPlayerLayout() {
    const expanded = Boolean(visibleLyricsHost()) && !visualFullscreenTarget;
    lyricsPlayerElements().forEach(player => {
      player.classList.toggle('soda-plugin-lyrics-player-expanded', expanded);
    });
  }
