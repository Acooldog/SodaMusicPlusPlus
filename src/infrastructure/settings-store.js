export function createSettingsStore(storage, key, defaults, qualityLabels = {}) {
  const read = () => {
    try {
      const stored = JSON.parse(storage.getItem(key) || '{}');
      if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return { ...defaults };
      const storedQuality = stored.quality === 'hi_res' ? 'highest' : stored.quality;
      return {
        enabled: stored.enabled === true,
        devTools: stored.devTools === true,
        quality: typeof storedQuality === 'string' && qualityLabels[storedQuality]
          ? storedQuality
          : defaults.quality,
        directory: typeof stored.directory === 'string'
          && stored.directory.trim().length <= 32768
          && stored.directory.trim()
          ? stored.directory.trim()
          : defaults.directory,
      };
    } catch (_) {
      return { ...defaults };
    }
  };
  const write = value => {
    try {
      storage.setItem(key, JSON.stringify({
        enabled: Boolean(value.enabled),
        devTools: Boolean(value.devTools),
        quality: value.quality,
        directory: value.directory,
      }));
    } catch (_) {}
  };
  return { read, write };
}
