import { createDownloadEventStream } from './download-event-stream.js';
import { createDownloadListView } from './download-list-view.js';
import { createDownloadSidebarView } from './download-sidebar-view.js';

export function createDownloadController(deps) {
  const ignoredJobs = new Set();
  const getDownloads = () => deps.getDownloads() || [];
  const normalize = value => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.min(100, Math.round(numeric))) : 0;
  };

  function findRecord(jobId) {
    return getDownloads().find(item => item.jobId === jobId);
  }

  function update(jobId, patch) {
    const record = findRecord(jobId);
    if (!record) return undefined;
    Object.assign(record, patch, { updatedAt: Date.now() });
    if (record.status === 'completed') record.progress = 100;
    deps.persistDownloads();
    listView.render();
    return record;
  }

  function handleEvent(eventName, payload) {
    if (!payload?.jobId || ignoredJobs.has(payload.jobId)) return;
    let record = findRecord(payload.jobId);
    if (!record) {
      record = {
        jobId: payload.jobId,
        trackId: payload.trackId || '',
        title: payload.title || '\u672a\u77e5\u6b4c\u66f2',
        artist: payload.artist || '',
        album: payload.album || '',
        quality: payload.quality || '',
        status: 'downloading',
        progress: 0,
        phase: '\u6b63\u5728\u4e0b\u8f7d',
        createdAt: Date.now(),
      };
      deps.setDownloads([record, ...getDownloads()]);
    }
    const status = eventName === 'download-completed' ? 'completed'
      : eventName === 'download-waiting' ? 'waiting'
        : eventName === 'download-failed' ? 'failed' : 'downloading';
    update(payload.jobId, {
      status,
      progress: normalize(payload.progress),
      phase: payload.phase || record.phase,
      chunkId: payload.chunkId || record.chunkId || '',
      output: payload.output || record.output || '',
      error: payload.error || record.error || '',
      validated: payload.validated === true || record.validated === true,
      cover: payload.cover || record.cover || '',
      trackId: payload.trackId || record.trackId || '',
    });
  }

  const listView = createDownloadListView({
    ...deps,
    setDownloads: deps.setDownloads,
    ignoreJob: jobId => ignoredJobs.add(jobId),
    retryRecord: deps.retryRecord,
    retryWaiting: () => getDownloads().filter(item => item.status === 'waiting').forEach(item => deps.retryRecord?.(item)),
  }, getDownloads);
  const sidebarView = createDownloadSidebarView(deps, openPage, closePage);
  const eventStream = createDownloadEventStream({
    window: deps.window,
    url: deps.downloadEventsUrl,
    onEvent: handleEvent,
    debugLog: deps.debugLog,
  });

  function openPage() {
    deps.document.body.classList.add('soda-plugin-download-page-open');
    deps.document.querySelectorAll('.soda-plugin-visual-selection-box').forEach(node => node.remove());
    sidebarView.mount();
    const page = listView.ensurePage() || listView.getPage() || listView.createPage();
    if (!page) return;
    sidebarView.setActive(true);
    listView.openPage();
    deps.onPageOpen?.();
  }

  function closePage() {
    deps.document.body.classList.remove('soda-plugin-download-page-open');
    sidebarView.setActive(false);
    listView.closePage();
    deps.onPageClose?.();
  }

  function mount() {
    sidebarView.mount();
    eventStream.connect();
  }

  return {
    mount,
    openPage,
    closePage,
    render: listView.render,
    update,
  };
}
