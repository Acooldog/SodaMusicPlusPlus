function visibleNativePlayer(document) {
  return [...document.querySelectorAll('.bottom-player, [class*="bottom-player"]')]
    .filter(player => {
      const rect = player.getBoundingClientRect();
      const style = window.getComputedStyle(player);
      return rect.width > 320 && rect.height > 40
        && style.display !== 'none'
        && style.visibility !== 'hidden';
    })
    .sort((left, right) => right.getBoundingClientRect().height - left.getBoundingClientRect().height)[0];
}

export function syncDownloadPageInset(document, window) {
  const player = visibleNativePlayer(document);
  const playerHeight = player
    ? Math.max(0, Math.ceil(window.innerHeight - player.getBoundingClientRect().top))
    : 0;
  document.documentElement.style.setProperty(
    '--soda-plugin-native-player-height',
    `${playerHeight}px`,
  );
  return playerHeight;
}
