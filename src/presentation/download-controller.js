import { createDownloadEventStream } from './download-event-stream.js';
import { createDownloadListView } from './download-list-view.js';
import { createDownloadSidebarView } from './download-sidebar-view.js';
import { syncDownloadPageInset } from './download-layout.js';

export function createDownloadController(deps) {
  const ignoredJobs = new Set();
  let resizeBound = false;
  const getDownloads = () => deps.getDownloads() || [];
  const normalize = value => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.min(100, Math.round(numeric))) : 0;
  };

  function findRecord(jobId) {
    return getDownloads().find(item => item.jobId === jobId);
  }

  function update(jobId, patch) {
    if (ignoredJobs.has(jobId)) return undefined;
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
      lyrics: payload.lyrics || record.lyrics || '',
      coverData: payload.coverData || record.coverData || '',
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
    pauseDownloads: deps.pauseDownloads,
    resumeDownloads: deps.resumeDownloads,
    isDownloadPaused: deps.isDownloadPaused,
    cancelQueuedDownloads: deps.cancelQueuedDownloads,
    showDownloadToast: deps.showPluginToast,
    moveWaitingToQueue,
    endAllDownloads,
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
    syncDownloadPageInset(deps.document, deps.window);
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
    syncDownloadPageInset(deps.document, deps.window);
    deps.onPageClose?.();
  }

  function moveWaitingToQueue() {
    const waiting = getDownloads().filter(record => record.status === 'downloading' && /\u7f13\u5b58/.test(record.phase || ''));
    waiting.forEach(record => {
      ignoredJobs.add(record.jobId);
      Object.assign(record, { status: 'waiting', progress: 0, phase: '\u7b49\u5f85\u7f13\u5b58', updatedAt: Date.now() });
    });
    if (waiting.length) {
      deps.persistDownloads();
      listView.render();
      deps.showPluginToast(`\u5df2\u8f6c\u5165${waiting.length}\u9996\u7b49\u5f85\u7f13\u5b58\u961f\u5217`, true);
    }
  }

  function endAllDownloads() {
    deps.cancelQueuedDownloads?.();
    getDownloads().filter(record => record.status === 'downloading').forEach(record => {
      ignoredJobs.add(record.jobId);
      Object.assign(record, { status: 'failed', progress: 0, phase: '\u5df2\u7ed3\u675f\u4e0b\u8f7d', error: '\u7528\u6237\u7ed3\u675f', updatedAt: Date.now() });
    });
    deps.persistDownloads();
    listView.render();
    deps.showPluginToast('\u5df2\u7ed3\u675f\u6240\u6709\u4e0b\u8f7d', true);
  }

  function mount() {
    sidebarView.mount();
    eventStream.connect();
    if (!resizeBound) {
      resizeBound = true;
      deps.window.addEventListener('resize', () => syncDownloadPageInset(deps.document, deps.window));
    }
    syncDownloadPageInset(deps.document, deps.window);
  }

  return {
    mount,
    openPage,
    closePage,
    render: listView.render,
    update,
    moveWaitingToQueue,
    endAllDownloads,
  };
}
