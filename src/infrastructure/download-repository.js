import { createDownloadRecord } from '../domain/download-record.js';

export function createDownloadRepository(storage, key) {
  let records = [];
  try {
    const stored = JSON.parse(storage.getItem(key) || '[]');
    if (Array.isArray(stored)) {
      records = stored
        .filter(item => item && typeof item.jobId === 'string')
        .slice(0, 100)
        .map(createDownloadRecord);
    }
  } catch (_) {}
  return {
    list: () => records,
    replace(next) {
      records = Array.isArray(next) ? next.slice(0, 100) : [];
      try { storage.setItem(key, JSON.stringify(records)); } catch (_) {}
    },
  };
}
