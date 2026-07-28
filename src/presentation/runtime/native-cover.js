  function visibleCoverElement(host) {
    const cachedCover = visualCoverContainer?.classList.contains('soda-plugin-particle-cover-source-hidden')
      ? (visualCoverContainer?.querySelector('img[src], img[currentSrc]') || visualCoveredImage)
      : undefined;
    const candidates = [...document.querySelectorAll('img[src], img[currentSrc]')]
      .filter(element => {
        if (!element || element.classList.contains('soda-plugin-virtual-cover-anchor')
          || element.closest('.bottom-player') || element.closest(`[${visualDrawerMarker}]`)) return false;
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const ratio = rect.width / Math.max(1, rect.height);
        return rect.width >= 160
          && rect.height >= 160
          && ratio > 0.72
          && ratio < 1.38
          && style.display !== 'none'
          && (style.visibility !== 'hidden' || element === visualCoveredImage);
      });
    if (!candidates.length) {
      if (cachedCover?.isConnected) return cachedCover;
      return ensureVisualVirtualCoverAnchor(host);
    }
    return candidates.sort((left, right) => {
      const leftRect = left.getBoundingClientRect();
      const rightRect = right.getBoundingClientRect();
      const hostRect = host?.getBoundingClientRect();
      const leftDistance = hostRect ? Math.abs(leftRect.top - hostRect.top) : 0;
      const rightDistance = hostRect ? Math.abs(rightRect.top - hostRect.top) : 0;
      return (rightRect.width * rightRect.height - leftRect.width * leftRect.height) || leftDistance - rightDistance;
    })[0];
  }

  function visibleCoverContainer(host) {
    const hostRect = host?.getBoundingClientRect();
    return [...document.querySelectorAll('[class*="cover"], [class*="Cover"], .image')]
      .filter(element => {
        if (!element || element.closest('.bottom-player') || element.closest(`[${visualDrawerMarker}]`)) return false;
        if (element.matches(`[${visualStageMarker}], .soda-plugin-mineradio-fullscreen-surface`)) return false;
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        const ratio = rect.width / Math.max(1, rect.height);
        return rect.width >= 160
          && rect.height >= 160
          && ratio > 0.72
          && ratio < 1.38
          && style.display !== 'none'
          && style.visibility !== 'hidden';
      })
      .sort((left, right) => {
        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        const leftDistance = hostRect ? Math.abs(leftRect.top - hostRect.top) : 0;
        const rightDistance = hostRect ? Math.abs(rightRect.top - hostRect.top) : 0;
        return (rightRect.width * rightRect.height - leftRect.width * leftRect.height) || leftDistance - rightDistance;
      })[0];
  }

  function coverContainerForElement(image) {
    if (!image) return undefined;
    const candidate = image.closest('[class*="cover"], [class*="Cover"], .image');
    if (!candidate) return image;
    if (candidate.matches('.image')) return candidate;
    const imageRect = image.getBoundingClientRect();
    const candidateRect = candidate.getBoundingClientRect();
    const isNearCoverSize = candidateRect.width >= imageRect.width * 0.72
      && candidateRect.width <= imageRect.width * 2.6
      && candidateRect.height >= imageRect.height * 0.72
      && candidateRect.height <= imageRect.height * 2.6;
    return isNearCoverSize ? candidate : image;
  }

  function restoreVisualCoverNodeStyle(node) {
    const snapshot = visualCoverInlineStyleSnapshots.get(node);
    if (!snapshot) return;
    Object.entries(snapshot).forEach(([property, [value, priority]]) => {
      if (value) node.style.setProperty(property, value, priority);
      else node.style.removeProperty(property);
    });
    visualCoverInlineStyleSnapshots.delete(node);
  }

  function setVisualCoverNodeHidden(node, hidden) {
    if (!node) return;
    const hiddenClass = 'soda-plugin-particle-cover-source-hidden';
    if (hidden) {
      if (!visualCoverInlineStyleSnapshots.has(node)) {
        visualCoverInlineStyleSnapshots.set(node, {
          opacity: [node.style.getPropertyValue('opacity'), node.style.getPropertyPriority('opacity')],
          visibility: [node.style.getPropertyValue('visibility'), node.style.getPropertyPriority('visibility')],
          background: [node.style.getPropertyValue('background'), node.style.getPropertyPriority('background')],
          backgroundImage: [node.style.getPropertyValue('background-image'), node.style.getPropertyPriority('background-image')],
          pointerEvents: [node.style.getPropertyValue('pointer-events'), node.style.getPropertyPriority('pointer-events')],
        });
      }
      if (!node.classList.contains(hiddenClass)) node.classList.add(hiddenClass);
      const hiddenStyles = {
        opacity: '0',
        visibility: 'hidden',
        background: 'transparent',
        backgroundImage: 'none',
        pointerEvents: 'none',
      };
      Object.entries(hiddenStyles).forEach(([property, value]) => {
        const cssProperty = property.replace(/[A-Z]/g, match => `-${match.toLowerCase()}`);
        if (node.style.getPropertyValue(cssProperty) !== value
          || node.style.getPropertyPriority(cssProperty) !== 'important') {
          node.style.setProperty(cssProperty, value, 'important');
        }
      });
      return;
    }
    if (node.classList.contains(hiddenClass)) node.classList.remove(hiddenClass);
    restoreVisualCoverNodeStyle(node);
  }

  function restoreLegacyVisualCoverNodes(...exceptNodes) {
    const preservedNodes = new Set(exceptNodes.filter(Boolean));
    document.querySelectorAll('.soda-plugin-particle-cover-source-hidden').forEach(node => {
      if (!preservedNodes.has(node)) setVisualCoverNodeHidden(node, false);
    });
    [...visualCoverInlineStyleSnapshots.keys()]
      .filter(node => !preservedNodes.has(node))
      .forEach(node => setVisualCoverNodeHidden(node, false));
  }

  function visualPlaybackCoverSource() {
    const player = document.querySelector('.bottom-player, [class*="bottom-player"]');
    const playerImage = [...document.querySelectorAll('.bottom-player img[src], [class*="bottom-player"] img[src]')]
      .find(image => image.currentSrc || image.src);
    const playable = playableFromElement(player) || lastPlayable;
    return playerImage?.currentSrc || playerImage?.src || (playable ? coverUrl(playable, 1024) : '');
  }

  function ensureVisualVirtualCoverAnchor(host) {
    const source = visualPlaybackCoverSource();
    const hostRect = host?.getBoundingClientRect();
    if (!source || !hostRect?.width || !hostRect.height) {
      debugLogThrottled('visual-cover-anchor-unavailable', {
        source: Boolean(source),
        host: describeElement(host),
      }, 1800, 'visual-cover-anchor-unavailable');
      return undefined;
    }
    if (!visualVirtualCoverAnchor || !visualVirtualCoverAnchor.isConnected) {
      visualVirtualCoverAnchor = document.createElement('img');
      visualVirtualCoverAnchor.className = 'soda-plugin-virtual-cover-anchor';
      visualVirtualCoverAnchor.alt = '';
      visualVirtualCoverAnchor.setAttribute('aria-hidden', 'true');
      visualVirtualCoverAnchor.style.position = 'fixed';
      visualVirtualCoverAnchor.style.zIndex = '-1';
      visualVirtualCoverAnchor.style.opacity = '0';
      visualVirtualCoverAnchor.style.visibility = 'hidden';
      visualVirtualCoverAnchor.style.pointerEvents = 'none';
      visualVirtualCoverAnchor.style.objectFit = 'cover';
      document.body.appendChild(visualVirtualCoverAnchor);
    }
    const size = Math.max(180, Math.min(360, hostRect.height * 0.54, hostRect.width * 0.34));
    const left = hostRect.left + Math.max(12, hostRect.width * 0.08);
    const top = hostRect.top + Math.max(12, (hostRect.height - size) * 0.26);
    visualVirtualCoverAnchor.style.left = `${Math.round(left)}px`;
    visualVirtualCoverAnchor.style.top = `${Math.round(top)}px`;
    visualVirtualCoverAnchor.style.width = `${Math.round(size)}px`;
    visualVirtualCoverAnchor.style.height = `${Math.round(size)}px`;
    if (visualVirtualCoverAnchor.src !== source) visualVirtualCoverAnchor.src = source;
    debugLogThrottled('visual-cover-anchor-created', {
      source,
      host: describeElement(host),
      rect: { left: Math.round(left), top: Math.round(top), size: Math.round(size) },
    }, 1800, 'visual-cover-anchor-created');
    return visualVirtualCoverAnchor;
  }

  function removeVisualVirtualCoverAnchor() {
    visualVirtualCoverAnchor?.remove();
    visualVirtualCoverAnchor = undefined;
  }

  function visualCoverContextNodes() {
    const image = visualCoveredImage || visualStageCoverElement;
    const base = image?.getBoundingClientRect();
    const host = visualStageHostElement?.isConnected ? visualStageHostElement : undefined;
    const nodes = new Set([image, visualCoverContainer].filter(Boolean));
    if (!base?.width || !base.height) return nodes;
    let cursor = visualCoverContainer || image;
    for (let depth = 0; cursor && depth < 5; depth += 1, cursor = cursor.parentElement) {
      if (cursor === host || cursor === document.body) break;
      const rect = cursor.getBoundingClientRect();
      const ratio = rect.width / Math.max(1, rect.height);
      const nearCoverSize = rect.width >= base.width * 0.82
        && rect.width <= base.width * 2.4
        && rect.height >= base.height * 0.82
        && rect.height <= base.height * 2.4;
      if (nearCoverSize && ratio > 0.72 && ratio < 1.38) nodes.add(cursor);
    }
    return nodes;
  }

  function setVisualCoverSourceHidden(hidden) {
    const nodes = visualCoverContextNodes();
    debugLogThrottled('visual-cover-source-visibility', {
      hidden,
      nodes: [...nodes].slice(0, 6).map(describeElement),
    }, 1200, 'visual-cover-source-visibility');
    nodes.forEach(node => setVisualCoverNodeHidden(node, hidden));
    if (!hidden) {
      [...visualCoverInlineStyleSnapshots.keys()]
        .filter(node => !nodes.has(node))
        .forEach(node => setVisualCoverNodeHidden(node, false));
    }
  }

  function syncNativeCoverFullscreenVisibility(host, fullscreen) {
    document.querySelectorAll('.soda-plugin-native-cover-visible-fullscreen').forEach(node => {
      node.classList.remove('soda-plugin-native-cover-visible-fullscreen');
    });
    if (!fullscreen) return;
    let node = visualCoverContainer?.isConnected
      ? visualCoverContainer
      : visualCoveredImage?.isConnected ? visualCoveredImage : undefined;
    if (!node) return;
    while (node.parentElement && node.parentElement !== host && node.parentElement !== document.body) {
      node = node.parentElement;
    }
    node.classList.add('soda-plugin-native-cover-visible-fullscreen');
  }
