export function createDownloadSidebarView(deps, openPage, closePage) {
  let sidebarState;

  function setActive(active) {
    const item = sidebarState?.item;
    const sidebar = item?.closest('.sidebar') || deps.document.querySelector('.sidebar');
    if (!sidebar) return;
    sidebar.querySelectorAll('.item').forEach(node => {
      if (active && node !== item) node.classList.remove('active', 'router-link-active');
    });
    item?.classList.toggle('active', active);
    item?.classList.toggle('router-link-active', active);
  }

  function createIcon() {
    const image = deps.document.createElement('img');
    image.className = 'icon';
    image.setAttribute('data-v-3da62666', '');
    image.src = deps.downloadListIconUrl;
    image.alt = '';
    image.setAttribute('aria-hidden', 'true');
    return image;
  }

  function mount() {
    const sidebar = deps.document.querySelector('.sidebar');
    const scroll = sidebar?.querySelector('.scroll');
    if (!sidebar || !scroll) return;
    let section = scroll.querySelector(`[${deps.sidebarSectionMarker}]`);
    if (!section) {
      section = deps.document.createElement('div');
      section.className = 'menu playlist soda-plugin-download-sidebar';
      section.setAttribute('data-v-3da62666', '');
      section.setAttribute(deps.sidebarSectionMarker, '');
      const title = deps.document.createElement('div');
      title.className = 'title';
      title.setAttribute('data-v-3da62666', '');
      title.textContent = '\u4e0b\u8f7d\u533a';
      const item = deps.document.createElement('div');
      item.className = 'item simple';
      item.setAttribute('data-v-3da62666', '');
      item.setAttribute(deps.sidebarItemMarker, '');
      item.append(createIcon());
      const label = deps.document.createElement('div');
      label.className = 'label';
      label.setAttribute('data-v-3da62666', '');
      label.textContent = '\u4e0b\u8f7d\u5217\u8868';
      item.appendChild(label);
      item.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        openPage();
      });
      section.append(title, item);
      scroll.appendChild(section);
      sidebarState = { section, item };
    } else if (!sidebarState) {
      sidebarState = { section, item: section.querySelector(`[${deps.sidebarItemMarker}]`) };
    }
    if (!sidebar.__sodaPluginDownloadNavBound) {
      sidebar.__sodaPluginDownloadNavBound = true;
      sidebar.addEventListener('click', event => {
        const target = event.target instanceof deps.window.Element ? event.target : null;
        if (!target?.closest(`[${deps.sidebarSectionMarker}]`) && target?.closest('.item')) closePage();
      }, true);
    }
    if (!deps.document.__sodaPluginDownloadHistoryBound) {
      deps.document.__sodaPluginDownloadHistoryBound = true;
      deps.window.addEventListener('popstate', closePage);
      deps.window.addEventListener('hashchange', closePage);
    }
  }

  return { mount, setActive, getState: () => sidebarState };
}
