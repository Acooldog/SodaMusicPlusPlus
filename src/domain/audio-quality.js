const definitions = [
  { key: 'medium', label: '\u6807\u51c6\u97f3\u8d28', aliases: ['medium', 'standard', '\u6807\u51c6', '\u6807\u51c6\u97f3\u8d28'] },
  { key: 'higher', label: '\u9ad8\u97f3\u8d28', aliases: ['higher', '\u9ad8', '\u9ad8\u97f3\u8d28'] },
  { key: 'highest', label: '\u6781\u9ad8\u97f3\u8d28', aliases: ['highest', '\u6781\u9ad8', '\u6781\u9ad8\u97f3\u8d28'] },
  { key: 'hi_res', label: '\u5f55\u97f3\u5ba4\u97f3\u8d28', aliases: ['hi_res', 'hi-res', 'hires', 'studio', '\u5f55\u97f3\u5ba4', '\u5f55\u97f3\u5ba4\u97f3\u8d28'] },
  { key: 'lossless', label: '\u65e0\u635f\u97f3\u8d28', aliases: ['lossless', 'flac', '\u65e0\u635f', '\u65e0\u635f\u97f3\u8d28'] },
  { key: 'spatial', label: '\u8d85\u6e05\u5168\u666f\u58f0', aliases: ['spatial', 'panorama', 'surround', '\u8d85\u6e05\u5168\u666f\u58f0'] },
];

const definitionByKey = new Map(definitions.map(item => [item.key, item]));
const aliasToKey = new Map(definitions.flatMap(item => item.aliases.map(alias => [alias, item.key])));
const qualityPriority = ['hi_res', 'spatial', 'lossless', 'highest', 'higher', 'medium'];
const cacheOnlyQualityKeys = ['adapt', 'adapt_lower', 'adapt_lowest'];

export function audioQualityOrder() {
  return definitions.map(item => item.key);
}

export function audioQualityLabelMap() {
  return Object.fromEntries(definitions.map(item => [item.key, item.label]));
}

export function normalizeAudioQuality(value) {
  const raw = String(value || '').trim().toLowerCase();
  return aliasToKey.get(raw) || raw;
}

export function audioQualityLabel(value) {
  const key = normalizeAudioQuality(value);
  return definitionByKey.get(key)?.label || key;
}

export function audioQualityOptions(playable) {
  const available = availableAudioQualityKeys(playable);
  const keys = available.length ? available : audioQualityOrder();
  return keys.map(key => ({ key, label: audioQualityLabel(key) }));
}

export function availableAudioQualityKeys(playable) {
  const sources = [
    playable?.bit_rates,
    playable?.track?.bit_rates,
    playable?.song?.bit_rates,
    playable?.media?.bit_rates,
  ];
  const raw = sources.flatMap(value => Array.isArray(value) ? value : [])
    .map(item => item?.quality ?? item?.quality_key ?? item?.qualityKey ?? item?.value ?? item?.name)
    .filter(Boolean);
  return [...new Set(raw.map(normalizeAudioQuality))]
    .filter(key => definitionByKey.has(key));
}

export function audioQualityMatches(actual, requested) {
  return normalizeAudioQuality(actual) === normalizeAudioQuality(requested);
}

export function bestAvailableAudioQuality(keys = []) {
  const available = new Set(keys.map(normalizeAudioQuality));
  return qualityPriority.find(key => available.has(key)) || '';
}

export function fallbackAudioQuality(keys = [], strategy = 'highest') {
  const available = keys.map(normalizeAudioQuality);
  if (strategy === 'adaptive' && available.includes('adapt')) return 'adapt';
  return bestAvailableAudioQuality(available);
}

export function qualityFallbackChain(keys = [], requested = '', strategy = 'highest') {
  const available = [...new Set(keys.map(normalizeAudioQuality).filter(key => (
    definitionByKey.has(key) || cacheOnlyQualityKeys.includes(key)
  )))];
  if (!available.length) {
    return strategy === 'highest'
      ? qualityPriority.slice()
      : [normalizeAudioQuality(requested)].filter(Boolean);
  }
  const ordered = [
    ...qualityPriority.filter(key => available.includes(key)),
    ...cacheOnlyQualityKeys.filter(key => available.includes(key)),
  ];
  const normalizedRequested = normalizeAudioQuality(requested);
  if (!normalizedRequested) return ordered;
  if (!ordered.includes(normalizedRequested)) {
    return definitionByKey.has(normalizedRequested)
      ? [normalizedRequested, ...ordered]
      : ordered;
  }
  const start = ordered.indexOf(normalizedRequested);
  if (strategy === 'adaptive' && available.includes('adapt')) {
    return ['adapt', ...ordered.filter(key => key !== 'adapt')];
  }
  return ordered.slice(start);
}
