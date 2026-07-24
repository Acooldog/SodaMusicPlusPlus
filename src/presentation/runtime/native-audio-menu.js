  function findNativeAudioEffectItem(label) {
    const expected = String(label || '').trim();
    if (!expected) return undefined;
    const candidates = [...document.querySelectorAll('button, [role="menuitem"], .menu-item, [class*="effect"]')]
      .filter(node => !node.closest('[data-soda-plugin-audio-dialog]'))
      .map(node => ({ node, text: String(node.textContent || '').trim() }))
      .filter(item => item.text && item.text.includes(expected));
    const visible = candidates.filter(({ node }) => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0
        && style.display !== 'none' && style.visibility !== 'hidden';
    });
    const pool = visible.length ? visible : candidates;
    return pool.find(item => item.text === expected)?.node
      || pool.sort((left, right) => left.text.length - right.text.length)[0]?.node;
  }

  function findNativeAudioMenu() {
    const item = findNativeAudioEffectItem(nativeAudioEffectOptions[1][1]);
    const parent = item?.parentElement;
    return item?.closest('.menu, [role="menu"]')
      || parent?.closest('[class*="effect"], .menu, [role="menu"]')
      || parent;
  }

  function findNativeAudioGrid(menu) {
    const items = nativeAudioEffectOptions
      .map(([, label]) => findNativeAudioEffectItem(label))
      .filter(item => item && menu.contains(item));
    const parents = [...new Set(items.map(item => item.parentElement).filter(Boolean))];
    const grid = parents
      .map(parent => ({
        parent,
        count: items.filter(item => item.parentElement === parent).length,
      }))
      .sort((left, right) => right.count - left.count)
      .find(item => item.count >= 2)?.parent;
    return grid || items.at(-1)?.parentElement || menu;
  }

  function createNativeAudioPluginItem(marker, className, clickHandler) {
    const sample = findNativeAudioEffectItem(nativeAudioEffectOptions.at(-1)[1])
      || findNativeAudioEffectItem(nativeAudioEffectOptions[0][1]);
    const item = sample ? sample.cloneNode(true) : document.createElement('div');
    item.setAttribute(marker, '');
    item.classList.add(className);
    item.addEventListener('click', clickHandler);
    return item;
  }

  function setNativeAudioItemText(item, title, description) {
    const leaves = [...item.querySelectorAll('*')]
      .filter(node => node.children.length === 0 && String(node.textContent || '').trim());
    if (leaves.length >= 2) {
      leaves[0].textContent = title;
      leaves[1].textContent = description;
      return;
    }
    item.textContent = title;
  }
