export function createDownloadListView(deps, getDownloads) {
  let page;
  let tab = 'downloading';
  let contextMenu;
  const normalize = value => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.min(100, Math.round(numeric))) : 0;
  };
  const findRecord = jobId => getDownloads().find(item => item.jobId === jobId);
  const statusText = record => record.status === 'completed' ? '\u4e0b\u8f7d\u5b8c\u6210'
    : record.status === 'waiting' ? '\u7b49\u5f85\u7f13\u5b58'
      : record.status === 'failed' ? record.error || '\u4e0b\u8f7d\u5931\u8d25' : record.phase || '\u6b63\u5728\u4e0b\u8f7d';

  function closeMenu() {
    if (!contextMenu) return;
    const menu = contextMenu;
    contextMenu = undefined;
    deps.document.removeEventListener('click', closeMenu, true);
    deps.document.removeEventListener('contextmenu', closeMenu, true);
    deps.document.removeEventListener('keydown', closeEscape, true);
    menu.remove();
  }

  function closeEscape(event) {
    if (event.key === 'Escape') closeMenu();
  }

  function removeRecord(record) {
    deps.ignoreJob?.(record.jobId);
    deps.setDownloads(getDownloads().filter(item => item.jobId !== record.jobId));
    deps.persistDownloads();
    render();
    deps.showPluginToast('\u5df2\u5220\u9664\u4e0b\u8f7d\u8bb0\u5f55', true);
  }

  function openLocation(record) {
    if (!record.output) return deps.showPluginToast('\u672a\u627e\u5230\u97f3\u9891\u8f93\u51fa\u8def\u5f84');
    const normalized = String(record.output).replace(/[\\/][^\\/]*$/, '');
    const url = encodeURI(`file:///${normalized.replace(/\\/g, '/')}`);
    deps.debugLog('download-location-open', { jobId: record.jobId, output: record.output, url });
    if (!deps.openExternalUrl(url)) deps.showPluginToast('\u65e0\u6cd5\u6253\u5f00\u6587\u4ef6\u6240\u5728\u4f4d\u7f6e');
  }

  function retry(record) {
    closeMenu();
    deps.retryRecord?.(record);
  }

  function openMenu(x, y, record) {
    closeMenu();
    const menu = deps.document.createElement('div');
    menu.className = 'menu soda-plugin-download-context-menu';
    menu.setAttribute('data-v-a3c1393e', '');
    const options = record.status === 'completed'
      ? [{ label: '\u6253\u5f00\u6587\u4ef6\u6240\u5728\u4f4d\u7f6e', action: () => openLocation(record) }]
      : record.status === 'waiting'
        ? [{ label: '\u91cd\u8bd5', action: () => retry(record) }]
        : [];
    options.push({ label: '\u5220\u9664', action: () => removeRecord(record) });
    options.forEach(option => {
      const item = deps.document.createElement('div');
      item.className = 'menu-item';
      item.setAttribute('data-v-6f2a15b2', '');
      item.textContent = option.label;
      item.addEventListener('click', event => {
        event.stopPropagation();
        closeMenu();
        option.action();
      });
      menu.appendChild(item);
    });
    deps.document.body.appendChild(menu);
    menu.style.left = `${Math.min(Math.max(8, x), deps.window.innerWidth - 208)}px`;
    menu.style.top = `${Math.min(Math.max(8, y), deps.window.innerHeight - menu.offsetHeight - 8)}px`;
    contextMenu = menu;
    deps.window.setTimeout(() => {
      deps.document.addEventListener('click', closeMenu, true);
      deps.document.addEventListener('contextmenu', closeMenu, true);
      deps.document.addEventListener('keydown', closeEscape, true);
    }, 0);
  }

  function createPage() {
    const host = deps.document.querySelector('.page');
    if (!host) return undefined;
    page = deps.document.createElement('section');
    page.className = 'soda-plugin-download-page';
    page.setAttribute(deps.downloadPageMarker, '');
    page.hidden = true;
    const header = deps.document.createElement('div');
    header.className = 'soda-plugin-download-header';
    const title = deps.document.createElement('h1');
    title.textContent = '\u4e0b\u8f7d\u5217\u8868';
    header.appendChild(title);
    const tabs = deps.document.createElement('div');
    tabs.className = 'soda-plugin-download-tabs';
    for (const [key, label] of [['downloading', '\u6b63\u5728\u4e0b\u8f7d'], ['waiting', '\u7b49\u5f85\u7f13\u5b58'], ['completed', '\u4e0b\u8f7d\u5b8c\u6210']]) {
      const button = deps.document.createElement('button');
      button.type = 'button';
      button.className = 'soda-plugin-download-tab';
      button.dataset.tab = key;
      button.textContent = label;
      button.addEventListener('click', () => { tab = key; render(); });
      tabs.appendChild(button);
    }
    const controls = deps.document.createElement('div');
    controls.className = 'soda-plugin-download-controls';
    const moveWaiting = deps.document.createElement('button');
    moveWaiting.type = 'button';
    moveWaiting.className = 'soda-plugin-download-control';
    moveWaiting.textContent = '\u8f6c\u5165\u7b49\u5f85\u7f13\u5b58';
    moveWaiting.addEventListener('click', () => { deps.moveWaitingToQueue?.(); render(); });
    const pause = deps.document.createElement('button');
    pause.type = 'button';
    pause.className = 'soda-plugin-download-control';
    pause.setAttribute('data-soda-plugin-download-pause', '');
    pause.addEventListener('click', () => {
      if (deps.isDownloadPaused?.()) deps.resumeDownloads?.();
      else deps.pauseDownloads?.();
      render();
    });
    const endAll = deps.document.createElement('button');
    endAll.type = 'button';
    endAll.className = 'soda-plugin-download-control';
    endAll.textContent = '\u7ed3\u675f\u5168\u90e8\u4e0b\u8f7d';
    endAll.addEventListener('click', () => { deps.endAllDownloads?.(); render(); });
    controls.append(moveWaiting, pause, endAll);
    const retryAll = deps.document.createElement('button');
    retryAll.type = 'button';
    retryAll.className = 'soda-plugin-download-retry-all';
    retryAll.textContent = '\u6279\u91cf\u91cd\u8bd5';
    retryAll.hidden = true;
    retryAll.addEventListener('click', () => deps.retryWaiting?.());
    const list = deps.document.createElement('div');
    list.className = 'soda-plugin-download-list';
    list.setAttribute('data-soda-plugin-download-list', '');
    page.addEventListener('contextmenu', event => {
      const target = event.target instanceof deps.window.Element ? event.target : null;
      const row = target?.closest('.soda-plugin-download-row');
      const record = row ? findRecord(row.dataset.jobId) : undefined;
      if (!record) return;
      event.preventDefault();
      event.stopPropagation();
      openMenu(event.clientX, event.clientY, record);
    });
    page.append(header, tabs, controls, retryAll, list);
    host.appendChild(page);
    return page;
  }

  function render() {
    if (!page) return;
    page.querySelectorAll('.soda-plugin-download-tab').forEach(button => {
      button.classList.toggle('active', button.dataset.tab === tab);
    });
    const list = page.querySelector('[data-soda-plugin-download-list]');
    if (!list) return;
    list.replaceChildren();
    const visible = getDownloads().filter(record => tab === 'completed'
      ? record.status === 'completed' : tab === 'waiting'
        ? record.status === 'waiting' : !['completed', 'waiting'].includes(record.status));
    const retryAll = page.querySelector('.soda-plugin-download-retry-all');
    if (retryAll) retryAll.hidden = tab !== 'waiting' || !visible.length;
    const controls = page.querySelector('.soda-plugin-download-controls');
    if (controls) controls.hidden = tab !== 'downloading';
    const pause = page.querySelector('[data-soda-plugin-download-pause]');
    if (pause) pause.textContent = deps.isDownloadPaused?.() ? '\u7ee7\u7eed\u4e0b\u8f7d' : '\u6682\u505c\u4e0b\u8f7d';
    if (!visible.length) {
      const empty = deps.document.createElement('div');
      empty.className = 'soda-plugin-download-empty';
      empty.textContent = tab === 'completed' ? '\u6682\u65e0\u4e0b\u8f7d\u5b8c\u6210\u7684\u97f3\u4e50' : tab === 'waiting' ? '\u6682\u65e0\u7b49\u5f85\u7f13\u5b58\u7684\u97f3\u4e50' : '\u6682\u65e0\u6b63\u5728\u4e0b\u8f7d\u7684\u97f3\u4e50';
      list.appendChild(empty);
      return;
    }
    visible.forEach(record => {
      const item = deps.document.createElement('div');
      item.className = `soda-plugin-download-row is-${record.status}`;
      item.dataset.jobId = record.jobId;
      const image = deps.document.createElement('img');
      image.className = 'soda-plugin-download-cover';
      image.alt = '';
      const cover = String(record.coverData || '').startsWith('data:image/')
        ? record.coverData
        : (typeof record.cover === 'string' && /^(?:https?|file|app):\/\//i.test(record.cover)
          ? record.cover : deps.coverUrl({ cover_url: record.cover }));
      if (cover) image.src = cover;
      image.hidden = !cover;
      const info = deps.document.createElement('div');
      info.className = 'soda-plugin-download-info';
      const name = deps.document.createElement('div');
      name.className = 'soda-plugin-download-name';
      name.textContent = record.title || '\u672a\u77e5\u6b4c\u66f2';
      const artist = deps.document.createElement('div');
      artist.className = 'soda-plugin-download-secondary';
      artist.textContent = [record.artist, record.album].filter(Boolean).join('  /  ') || '\u672a\u77e5\u6b4c\u624b';
      const status = deps.document.createElement('div');
      status.className = 'soda-plugin-download-status';
      status.textContent = statusText(record);
      const progress = deps.document.createElement('div');
      progress.className = 'soda-plugin-download-progress';
      const bar = deps.document.createElement('span');
      bar.style.width = `${normalize(record.progress)}%`;
      progress.appendChild(bar);
      const meta = deps.document.createElement('div');
      meta.className = 'soda-plugin-download-meta';
      meta.textContent = record.status === 'completed'
        ? `${record.validated ? '\u5df2\u6821\u9a8c' : '\u5df2\u5b8c\u6210'}${record.output ? `  ${record.output}` : ''}`
        : `${normalize(record.progress)}%`;
      info.append(name, artist, status, progress, meta);
      item.append(image, info);
      list.appendChild(item);
    });
  }

  return {
    createPage,
    render,
    closeMenu,
    getPage: () => page,
    ensurePage: () => {
      const host = deps.document.querySelector('.page');
      if (!page || !page.isConnected || page.parentElement !== host) page = undefined;
      return page || createPage();
    },
    openPage: () => { if (page) page.hidden = false; render(); },
    closePage: () => { closeMenu(); if (page) page.hidden = true; },
  };
}
