  function drawVisualFullscreenHighlightBloom(context, layout, progress, audioState) {
    const p = Math.max(0, Math.min(1, progress));
    const beat = audioState?.beat || 0;
    const pulse = audioState?.pulse || 0;
    const x = layout.lyricLeft + layout.lyricWidth * p + visualFullscreenLyricOffset.x;
    const y = layout.lyricCenterY + visualFullscreenLyricOffset.y
      - visualFullscreenMineradioLive.lift * 0.1;
    const radiusX = Math.max(42, Math.min(150, layout.lyricHeight * (1.05 + beat * 0.32)));
    const radiusY = Math.max(24, Math.min(82, layout.lyricHeight * (0.42 + beat * 0.18)));
    context.save();
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = Math.max(0.12, Math.min(0.48, 0.18 + pulse * 0.12 + beat * 0.18));
    context.translate(x, y);
    context.scale(radiusX, radiusY);
    const bloom = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    bloom.addColorStop(0, 'rgba(255, 240, 184, 0.88)');
    bloom.addColorStop(0.36, 'rgba(156, 255, 223, 0.34)');
    bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
    context.fillStyle = bloom;
    context.beginPath();
    context.arc(0, 0, 1, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawVisualFullscreenCoverParticles(context, rect, now, audioState) {
    if (!visualStageImage || !visualStageParticles.length) return false;
    const beat = audioState?.beat || 0;
    const pulse = audioState?.pulse || 0;
    const time = now * 0.001;
    const stageRect = visualStage?.getBoundingClientRect();
    const scale = stageRect?.width > 0 ? rect.width / stageRect.width : 1;
    const stride = visualStageParticles.length > 5600 ? 2 : 1;
    context.save();
    context.globalCompositeOperation = 'source-over';
    context.beginPath();
    const radius = Math.min(34, rect.width * 0.1);
    context.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
    context.clip();
    for (let index = 0; index < visualStageParticles.length; index += stride) {
      const particle = visualStageParticles[index];
      const nx = particle.normalX - 0.5;
      const ny = particle.normalY - 0.5;
      const arc = Math.max(0, 1 - nx * nx * 3.2 - ny * ny * 1.35);
      const depth = Math.sqrt(arc);
      const wave = Math.sin(time * 4.8 + particle.phase + particle.normalX * 8.2);
      const lift = (beat * 0.16 + pulse * 0.08) * depth * (0.45 + particle.random * 0.55);
      const perspective = 0.86 + depth * 0.18;
      const x = rect.left + rect.width * (0.5 + nx * perspective)
        + Math.sin(time * 1.25 + particle.phase) * (1.2 + beat * 3.4) * depth;
      const y = rect.top + rect.height * (0.5 + ny * perspective - lift)
        + wave * (0.8 + beat * 2.8) * depth;
      const size = Math.max(1, particle.baseSize * scale * (0.78 + depth * 0.52 + beat * 0.34));
      const alpha = Math.max(0.2, Math.min(1, particle.alpha * (0.86 + depth * 0.2)));
      context.globalAlpha = alpha;
      context.drawImage(
        visualStageImage,
        particle.sampleX,
        particle.sampleY,
        particle.sampleWidth,
        particle.sampleHeight,
        x - size * 0.5,
        y - size * 0.5,
        size,
        size,
      );
    }
    context.restore();
    context.save();
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 0.14 + beat * 0.08;
    context.strokeStyle = 'rgba(220, 255, 247, 0.72)';
    context.lineWidth = 1;
    context.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
    context.stroke();
    context.restore();
    return true;
  }

  function drawVisualFullscreenReferenceCover(context, layout, now, audioState) {
    const width = visualFullscreenCanvasWidth;
    const height = visualFullscreenCanvasHeight;
    const rect = visualFullscreenReferenceCoverLayout(width, height, layout);
    visualFullscreenReferenceCoverRect = rect;
    if (visualSelectedKind === 'reference-cover') updateVisualSelectionBox();
    drawVisualFullscreenCoverParticles(context, rect, now, audioState);
    return;
  }

  function drawVisualFullscreenMineradio(now, audioState) {
    if (!shouldUseFullscreenParticleDensity()) return;
    const canvas = ensureVisualFullscreenCanvas();
    const context = canvas?.getContext('2d');
    if (!context) return;
    const width = visualFullscreenCanvasWidth;
    const height = visualFullscreenCanvasHeight;
    context.clearRect(0, 0, width, height);
    const layout = visualFullscreenLayout(width, height);
    debugLogThrottled('visual-fullscreen-render', {
      width,
      height,
      progress: Number(visualFullscreenProgress.toFixed(3)),
      target: visualFullscreenTarget,
      particleCount: visualStageParticles.length,
      host: visualStageHostElement?.isConnected ? describeElement(visualStageHostElement) : null,
    }, 2500, 'visual-fullscreen-render');
    const beat = audioState?.beat || 0;
    const pulse = audioState?.pulse || 0;
    const time = now * 0.001;
    const glow = Math.min(1.2, 0.18 + beat * 0.52 + pulse * 0.42);
    const centerX = layout.stageCenterX;
    const centerY = layout.stageCenterY;
    const ambient = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, Math.max(layout.stageWidth, layout.stageHeight) * 0.76);
    ambient.addColorStop(0, `rgba(156, 255, 223, ${0.06 + glow * 0.04})`);
    ambient.addColorStop(0.48, 'rgba(20, 40, 46, 0.035)');
    ambient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    context.fillStyle = ambient;
    context.fillRect(0, 0, width, height);
    drawVisualFullscreenAura(context, layout, glow);
    drawVisualFullscreenReferenceCover(context, layout, now, audioState);
    context.globalCompositeOperation = 'source-over';
    const host = visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost();
    const activeLyric = findActiveVisualLyric(host);
    const text = isRenderableVisualLyricText(activeLyric?.textContent)
      ? activeLyric.textContent.trim() : '';
    if (text !== visualFullscreenLyricText) {
      visualFullscreenLyricText = text;
      visualFullscreenLyricStartedAt = now;
    }
    if (!text) {
      visualFullscreenMineradioStage?.classList.add('is-hidden');
      visualFullscreenLyricRect = undefined;
      return;
    }
    visualFullscreenMineradioStage?.classList.remove('is-hidden');
    let fontSize = Math.min(58, Math.max(32, visualFullscreenDefaults.lyricSize));
    context.font = `900 ${fontSize}px ${visualFullscreenDefaults.lyricFont}`;
    const maxTextWidth = Math.min(layout.lyricWidth * 0.92, width * 0.78);
    const measuredWidth = context.measureText(text).width;
    if (measuredWidth > maxTextWidth) {
      fontSize = Math.max(28, fontSize * maxTextWidth / measuredWidth);
      context.font = `900 ${fontSize}px ${visualFullscreenDefaults.lyricFont}`;
    }
    updateVisualFullscreenMineradioStage(layout, text, now, audioState, glow, fontSize);
    const lyricRect = visualFullscreenLyricRect || {
      left: layout.lyricLeft,
      top: layout.lyricTop,
      width: layout.lyricWidth,
      height: layout.lyricHeight,
      right: layout.lyricLeft + layout.lyricWidth,
      bottom: layout.lyricTop + layout.lyricHeight,
    };
    const textX = lyricRect.left + lyricRect.width * 0.5;
    const textY = lyricRect.top + lyricRect.height * 0.5;
    const sweep = (now - visualFullscreenLyricStartedAt) / 2200;
    drawVisualFullscreenHighlightBloom(context, layout, sweep, audioState);
    drawVisualFullscreenLyricGlow(context, text, textX, textY, fontSize, glow);
  }
