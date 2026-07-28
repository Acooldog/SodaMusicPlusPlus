  function drawVisualParticles(now) {
    if (!visualStageCanvas || !visualStage?.isConnected) return;
    followVisualStageTransition(now);
    const rect = visualStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (now - visualStageLastFrame < 33) {
      visualStageFrame = window.requestAnimationFrame(drawVisualParticles);
      return;
    }
    visualStageLastFrame = now;
    const context = visualStageCanvas.getContext('2d');
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, rect.width, rect.height);
    const audioState = readVisualAudioState(now);
    syncVisualLyricsStage(now, audioState);
    const rhythmFrame = createVisualRhythmFrame(audioState);
    for (const particle of visualStageParticles) {
      const localPulse = audioState.playing
        ? (Math.sin(audioState.playbackTime * Math.PI * 4 + particle.phase) + 1) * 0.5
        : 0;
      const motion = visualRhythmMotion(particle, audioState, rhythmFrame);
      const driftX = Math.sin(now * 0.0011 + particle.phase) * (0.6 + audioState.level * 1.8);
      const driftY = Math.cos(now * 0.0013 + particle.phase) * (0.4 + localPulse * 1.4);
      const lift = audioState.playing
        ? (0.025 + audioState.beat * 0.14) * (1 - particle.normalY) * (0.8 + particle.random * 0.4)
        : 0;
      const centerX = rect.width * 0.5;
      const centerY = rect.height * 0.5;
      const perspectiveX = centerX + (particle.baseX - centerX) * particle.perspective;
      const perspectiveY = centerY + (particle.baseY - centerY) * particle.perspective;
      const x = perspectiveX + motion.x * rect.width + driftX;
      const y = perspectiveY + motion.y * rect.height - lift * rect.height + driftY;
      const pulse = 0.84 + localPulse * 0.16 + motion.scale * 0.42;
      const size = particle.baseSize * (0.68 + particle.depth * 0.5 + localPulse * 0.08 + motion.scale);
      context.globalAlpha = Math.max(0.12, Math.min(1, particle.alpha * pulse * (0.72 + particle.depth * 0.28)));
      if (visualStageImage) {
        context.drawImage(
          visualStageImage,
          particle.sampleX,
          particle.sampleY,
          particle.sampleWidth,
          particle.sampleHeight,
          x,
          y,
          size,
          size,
        );
      } else {
        context.fillStyle = '#d8d8d8';
        context.fillRect(x, y, size, size);
      }
    }
    context.globalAlpha = 1;
    updateVisualFullscreenTransition(now);
    if (shouldUseFullscreenParticleDensity()) syncNativeCoverVisibility();
    drawVisualFullscreenMineradio(now, audioState);
    visualStageFrame = window.requestAnimationFrame(drawVisualParticles);
  }

  function startVisualStage(coverElement) {
    if (!coverElement) return;
    const coverContainer = coverContainerForElement(coverElement);
    const coverChanged = visualCoveredImage !== coverElement;
    const coverContainerChanged = visualCoverContainer !== coverContainer;
    const keepCoverHidden = visualStageParticles.length > 0;
    restoreLegacyVisualCoverNodes(coverElement, coverContainer);
    if (coverChanged || coverContainerChanged) {
      setVisualCoverNodeHidden(coverElement, keepCoverHidden);
      setVisualCoverNodeHidden(coverContainer, keepCoverHidden);
    }
    const measuredSourceRect = coverElement.getBoundingClientRect();
    const sourceRect = measuredSourceRect.width && measuredSourceRect.height
      ? measuredSourceRect
      : visualCoverSourceRect;
    if (!sourceRect?.width || !sourceRect?.height) return;
    if (!visualStage) {
      visualStage = document.createElement('div');
      visualStage.className = 'soda-plugin-mineradio-stage';
      visualStage.setAttribute(visualStageMarker, '');
      visualStage.style.position = 'fixed';
      visualStageCanvas = document.createElement('canvas');
      visualStageCanvas.className = 'soda-plugin-mineradio-canvas';
      visualStage.appendChild(visualStageCanvas);
      document.body.appendChild(visualStage);
    }
    if (visualStageCoverElement !== coverElement) {
      visualStageCoverElement = coverElement;
      visualCoveredImage = coverElement;
      visualCoverContainer = coverContainer;
      visualCoverSourceRect = {
        left: sourceRect.left,
        top: sourceRect.top,
        width: sourceRect.width,
        height: sourceRect.height,
        right: sourceRect.right,
        bottom: sourceRect.bottom,
      };
      positionVisualStage(coverElement);
      resizeVisualStage();
    }
    syncNativeCoverFullscreenVisibility(
      !isSodaListeningMode() && visualStageHostElement?.isConnected
        ? visualStageHostElement : visibleLyricsHost(),
      false,
    );
    syncVisualStageShape(coverElement, coverContainer);
    if (!visualResizeBound) {
      window.addEventListener('resize', resizeVisualStage);
      visualResizeBound = true;
    }
    visualCoveredImage = coverElement;
    visualCoverContainer = coverContainer;
    resizeVisualStage();
    const isVirtualCover = coverElement.classList.contains('soda-plugin-virtual-cover-anchor');
    const playableSource = !isVirtualCover && lastPlayable ? coverUrl(lastPlayable, 640) : '';
    const domSource = coverElement.currentSrc || coverElement.src || '';
    const source = playableSource || domSource;
    const canReuseDomImage = source === domSource;
    const domImageReady = canReuseDomImage
      && coverElement.tagName === 'IMG'
      && coverElement.complete
      && Boolean(coverElement.naturalWidth || coverElement.width);
    debugLogThrottled('visual-cover-source-resolve', {
      source,
      domSource,
      playableSource,
      domImageReady,
      isVirtualCover,
      image: describeElement(coverElement),
    }, 1800, 'visual-cover-source-resolve');
    if (source) {
      const sourceChanged = source !== visualStageImageSource;
      if (sourceChanged) {
        setVisualCoverNodeHidden(coverElement, keepCoverHidden);
        if (coverContainer !== coverElement) setVisualCoverNodeHidden(coverContainer, keepCoverHidden);
        visualStageImageSource = source;
        visualStage.style.setProperty('--soda-plugin-cover-image', `url(${source})`);
      }
      if (domImageReady) {
        if (visualStageImage !== coverElement || sourceChanged) {
          visualStageImage = coverElement;
          buildCoverParticles(coverElement);
          debugLog('visual-cover-dom-reused', { source });
        }
      } else if (sourceChanged || !visualStageImage) {
        const image = new Image();
        image.onload = () => {
          if (visualStageImageSource !== source) return;
          visualStageImage = image;
          buildCoverParticles(image);
        };
        image.onerror = () => {
          if (visualStageImageSource !== source) return;
          const fallbackReady = source === domSource
            && coverElement.tagName === 'IMG'
            && coverElement.complete
            && Boolean(coverElement.naturalWidth || coverElement.width);
          if (fallbackReady) {
            visualStageImage = coverElement;
            buildCoverParticles(coverElement);
            debugLog('visual-cover-dom-fallback', { source, domSource });
            return;
          }
          visualStageImage = undefined;
          buildCoverParticles(undefined);
          debugLog('visual-cover-load-error', { source });
        };
        image.src = source;
      }
    } else if (!source) {
      visualStageImage = undefined;
      visualStageImageSource = undefined;
      visualStage.style.removeProperty('--soda-plugin-cover-image');
      buildCoverParticles(undefined);
    }
    if (visualStageParticles.length) setVisualCoverSourceHidden(true);
    applyVisualSettings(visibleLyricsHost());
    if (!visualStageFrame) visualStageFrame = window.requestAnimationFrame(drawVisualParticles);
  }
