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

  function drawVisualFullscreenReferenceCover(context, layout, now, audioState) {
    const width = visualFullscreenCanvasWidth;
    const height = visualFullscreenCanvasHeight;
    const rect = visualFullscreenReferenceCoverLayout(width, height, layout);
    visualFullscreenReferenceCoverRect = rect;
    if (visualSelectedKind === 'reference-cover') updateVisualSelectionBox();
    const time = now * 0.001;
    const beat = audioState?.beat || 0;
    const pulse = audioState?.pulse || 0;
    const radius = Math.min(34, rect.width * 0.1);
    const roundedPath = () => {
      context.beginPath();
      context.moveTo(rect.left + radius, rect.top);
      context.lineTo(rect.left + rect.width - radius, rect.top);
      context.quadraticCurveTo(rect.left + rect.width, rect.top, rect.left + rect.width, rect.top + radius);
      context.lineTo(rect.left + rect.width, rect.top + rect.height - radius);
      context.quadraticCurveTo(rect.left + rect.width, rect.top + rect.height, rect.left + rect.width - radius, rect.top + rect.height);
      context.lineTo(rect.left + radius, rect.top + rect.height);
      context.quadraticCurveTo(rect.left, rect.top + rect.height, rect.left, rect.top + rect.height - radius);
      context.lineTo(rect.left, rect.top + radius);
      context.quadraticCurveTo(rect.left, rect.top, rect.left + radius, rect.top);
      context.closePath();
    };
    context.save();
    context.globalCompositeOperation = 'source-over';
    context.shadowColor = 'rgba(0, 0, 0, 0.34)';
    context.shadowBlur = 28 + beat * 18;
    context.shadowOffsetY = 12;
    const coverGradient = context.createLinearGradient(rect.left, rect.top, rect.right || rect.left + rect.width, rect.top + rect.height);
    coverGradient.addColorStop(0, 'rgba(22, 37, 45, 0.98)');
    coverGradient.addColorStop(0.54, 'rgba(13, 24, 31, 0.98)');
    coverGradient.addColorStop(1, 'rgba(4, 12, 17, 0.99)');
    roundedPath();
    context.fillStyle = coverGradient;
    context.fill();
    context.shadowColor = 'transparent';
    roundedPath();
    context.clip();
    if (visualStageImage) {
      context.save();
      context.globalAlpha = 0.16;
      context.filter = 'blur(8px) saturate(0.78) brightness(0.68)';
      context.drawImage(visualStageImage, rect.left, rect.top, rect.width, rect.height);
      context.restore();
    }
    context.globalCompositeOperation = 'lighter';
    for (let index = 0; index < visualFullscreenParticles.length; index += 2) {
      const particle = visualFullscreenParticles[index];
      const lane = Math.floor(particle.lane * 5);
      const local = (particle.lane * 5) % 1;
      const flow = (particle.phase + time * (0.018 + particle.depth * 0.026)) % 1;
      const edge = Math.sin(Math.PI * flow);
      const x = rect.left + (flow - 0.5) * rect.width * 1.18 + Math.sin(time * 0.8 + particle.seed) * 4;
      const curve = Math.sin(flow * Math.PI * 2.1 + particle.seed + time * 0.32);
      const y = rect.top + rect.height * 0.5
        + (lane - 2) * rect.height * 0.12
        + curve * rect.height * (0.12 + particle.depth * 0.11)
        + (local - 0.5) * rect.height * 0.12;
      const size = Math.max(1, particle.size * (0.8 + edge * 1.2 + beat * 0.52 + pulse * 0.22));
      const glow = context.createRadialGradient(x, y, 0, x, y, size * 4.2);
      glow.addColorStop(0, 'rgba(255, 240, 184, 0.92)');
      glow.addColorStop(0.36, 'rgba(156, 255, 223, 0.7)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.globalAlpha = 0.2 + edge * 0.46 + particle.depth * 0.16;
      context.fillStyle = glow;
      context.beginPath();
      context.arc(x, y, size * 4.2, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
    context.save();
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 0.42 + beat * 0.12;
    context.strokeStyle = 'rgba(190, 255, 238, 0.72)';
    context.lineWidth = 1;
    roundedPath();
    context.stroke();
    context.restore();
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
    context.globalCompositeOperation = 'lighter';
    const particleWidth = Math.min(width - 48, layout.stageWidth * 1.16 + 140);
    const particleHeight = layout.stageHeight * 1.34;
    for (const particle of visualFullscreenParticles) {
      const lane = Math.floor(particle.lane * 5);
      const local = (particle.lane * 5) % 1;
      const speed = 0.018 + particle.depth * 0.03 + lane * 0.002 + (audioState?.bass || 0) * 0.012;
      const flow = (particle.phase + time * speed) % 1;
      const edge = Math.sin(Math.PI * flow);
      const x = centerX + (flow - 0.5) * particleWidth * (1.02 + particle.depth * 0.18);
      const curve = Math.sin(flow * Math.PI * (1.8 + particle.depth * 0.6) + particle.seed + time * 0.32);
      const y = centerY
        + (lane - 2) * particleHeight * 0.13
        + curve * particleHeight * (0.16 + particle.depth * 0.18)
        + (local - 0.5) * particleHeight * 0.13
        + Math.sin(time * (0.42 + particle.depth * 0.32) + particle.seed) * (4 + beat * 10);
      const twinkle = Math.pow(0.5 + 0.5 * Math.sin(time * (0.7 + particle.depth * 0.4) + particle.seed), 4);
      const radius = Math.max(0.7, particle.size * (0.75 + edge * 1.45 + twinkle * 0.85 + beat * 0.55));
      const particleGlow = context.createRadialGradient(x, y, 0, x, y, radius * 4.5);
      particleGlow.addColorStop(0, `rgba(255, 240, 184, ${0.88})`);
      particleGlow.addColorStop(0.34, `rgba(156, 255, 223, ${0.68})`);
      particleGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.globalAlpha = 0.16 + edge * 0.44 + twinkle * 0.24;
      context.fillStyle = particleGlow;
      context.beginPath();
      context.arc(x, y, radius * 4.5, 0, Math.PI * 2);
      context.fill();
    }
    context.globalCompositeOperation = 'source-over';
    const host = visualStageHostElement?.isConnected ? visualStageHostElement : visibleLyricsHost();
    const activeLyric = findActiveVisualLyric(host);
    const text = activeLyric?.textContent?.trim() || lastPlayable?.title || 'Mineradio';
    if (text !== visualFullscreenLyricText) {
      visualFullscreenLyricText = text;
      visualFullscreenLyricStartedAt = now;
    }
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
