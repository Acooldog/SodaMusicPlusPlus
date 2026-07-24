  function visualFullscreenLayout(width, height) {
    const stageWidth = Math.min(1040, width - 48, width * 0.52);
    const stageHeight = Math.min(560, height - 178, height * 0.61);
    const stageLeft = (width - stageWidth) * 0.5;
    const stageTop = Math.max(24, height * 0.067);
    const lyricWidth = Math.min(420, width * 0.42);
    const lyricHeight = Math.min(106, height * 0.118);
    const lyricTop = Math.min(height - lyricHeight - 48, stageTop + stageHeight + 20);
    return {
      stageLeft,
      stageTop,
      stageWidth,
      stageHeight,
      stageCenterX: stageLeft + stageWidth * 0.5,
      stageCenterY: stageTop + stageHeight * 0.5,
      lyricLeft: (width - lyricWidth) * 0.5,
      lyricTop,
      lyricWidth,
      lyricHeight,
      lyricCenterX: width * 0.5,
      lyricCenterY: lyricTop + lyricHeight * 0.5,
    };
  }

  function drawVisualFullscreenAura(context, layout, glow) {
    const radiusX = layout.stageWidth * (0.52 + glow * 0.04);
    const radiusY = layout.stageHeight * (0.7 + glow * 0.06);
    context.save();
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 0.82;
    context.translate(layout.stageCenterX, layout.stageCenterY);
    context.scale(radiusX, radiusY);
    const aura = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    aura.addColorStop(0, 'rgba(255, 240, 184, 0.16)');
    aura.addColorStop(0.28, 'rgba(156, 255, 223, 0.10)');
    aura.addColorStop(0.66, 'rgba(168, 246, 255, 0.025)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    context.fillStyle = aura;
    context.beginPath();
    context.arc(0, 0, 1, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawVisualFullscreenLyricGlow(context, text, x, y, fontSize, glow) {
    const color = glow > 0.72 ? '#fff0b8' : '#9cffdf';
    const layers = [
      { blur: 10, alpha: 0.46, stroke: Math.max(5, fontSize * 0.08) },
      { blur: 24, alpha: 0.3, stroke: Math.max(8, fontSize * 0.14) },
      { blur: 48, alpha: 0.16, stroke: Math.max(12, fontSize * 0.2) },
      { blur: 78, alpha: 0.07, stroke: Math.max(16, fontSize * 0.28) },
    ];
    context.save();
    context.globalCompositeOperation = 'lighter';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `900 ${fontSize}px ${visualFullscreenDefaults.lyricFont}`;
    for (const layer of layers) {
      context.save();
      context.filter = `blur(${layer.blur}px)`;
      context.globalAlpha = layer.alpha * (0.72 + glow * 0.28);
      context.fillStyle = color;
      context.strokeStyle = color;
      context.lineWidth = layer.stroke;
      context.strokeText(text, x, y);
      context.fillText(text, x, y);
      context.restore();
    }
    context.restore();
  }

  function visualFullscreenReferenceCoverLayout(width, height, layout) {
    const nativeNode = visualStage?.isConnected
      ? visualStage
      : visualCoveredImage?.isConnected
        ? visualCoveredImage
        : visualCoverContainer?.isConnected ? visualCoverContainer : undefined;
    const nativeRect = nativeNode?.getBoundingClientRect();
    const nativeSize = nativeRect?.width > 120 && nativeRect?.height > 120
      ? Math.min(nativeRect.width, nativeRect.height)
      : 0;
    const size = Math.max(220, Math.min(
      360,
      layout.stageHeight * 0.58,
      nativeSize || 360,
    ));
    const gap = Math.max(28, Math.round(size * 0.12));
    let left = nativeRect?.width > 120
      ? nativeRect.right + gap
      : layout.stageCenterX + gap;
    let top = nativeRect?.height > 120
      ? nativeRect.top + (nativeRect.height - size) * 0.5
      : layout.stageCenterY - size * 0.5;
    if (left + size > width - 24) {
      left = nativeRect?.width > 120
        ? nativeRect.left - size - gap
        : layout.stageCenterX - size - gap;
    }
    left = Math.max(24, Math.min(width - size - 24, left + visualSelectionReferenceCoverOffset.x));
    top = Math.max(24, Math.min(height - size - 48, top + visualSelectionReferenceCoverOffset.y));
    return {
      left,
      top,
      width: size,
      height: size,
      centerX: left + size * 0.5,
      centerY: top + size * 0.5,
    };
  }

  function updateVisualFullscreenMineradioStage(layout, text, now, audioState, glow, fontSize) {
    const stage = ensureVisualFullscreenMineradioStage();
    const line = visualFullscreenMineradioLine;
    if (!stage || !line) return;
    const width = visualFullscreenCanvasWidth;
    const height = visualFullscreenCanvasHeight;
    const stageWidth = Math.max(300, Math.min(layout.lyricWidth + 96, width - 48));
    const stageHeight = Math.max(92, Math.min(172, layout.lyricHeight + 62));
    const stageLeft = layout.lyricCenterX - stageWidth * 0.5 + visualFullscreenLyricOffset.x;
    const stageTop = layout.lyricCenterY - stageHeight * 0.5 + visualFullscreenLyricOffset.y;
    stage.style.left = `${Math.round(stageLeft)}px`;
    stage.style.top = `${Math.round(stageTop)}px`;
    stage.style.width = `${Math.round(stageWidth)}px`;
    stage.style.height = `${Math.round(stageHeight)}px`;
    line.style.fontFamily = visualFullscreenDefaults.lyricFont;
    line.style.fontSize = `${Math.round(fontSize)}px`;
    line.style.fontWeight = '900';
    line.style.lineHeight = '1';

    const safeText = text || 'Mineradio';
    if (safeText !== visualFullscreenMineradioLineText) {
      visualFullscreenMineradioLineText = safeText;
      line.textContent = safeText;
      line.setAttribute('data-text', safeText);
      line.classList.remove('soda-plugin-mineradio-reference-line-enter');
      void line.offsetWidth;
      line.classList.add('soda-plugin-mineradio-reference-line-enter');
    }
    const sweep = Math.max(0, Math.min(1, (now - visualFullscreenLyricStartedAt) / 2200));
    line.style.setProperty('--soda-plugin-mineradio-line-progress', `${(sweep * 100).toFixed(2)}%`);

    // This is the reference project's applyStageMotion, adapted to the plugin analyser.
    const motionBeat = Math.max(0, Math.min(1.35, audioState?.beat || 0));
    const motionSolar = Math.max(0, Math.min(1.45,
      (audioState?.pulse || 0) * 0.8 + motionBeat * 0.25,
    ));
    const motionBass = Math.max(0, Math.min(1.2, audioState?.bass || 0));
    const targetLift = Math.min(22,
      motionBeat * 18 + motionSolar * 5.2 + motionBass * 4.4,
    );
    visualFullscreenMineradioLive.lift += (targetLift - visualFullscreenMineradioLive.lift)
      * (targetLift > visualFullscreenMineradioLive.lift ? 0.46 : 0.16);
    const time = now * 0.001;
    const floatY = Math.sin(time * 1.08) * -9.8 + Math.sin(time * 2.10 + 0.7) * 3.1;
    const floatX = Math.sin(time * 0.70 + 0.4) * 6.2 + Math.sin(time * 1.18 + 1.1) * 2.6;
    const bobY = floatY - visualFullscreenMineradioLive.lift;
    const bobX = floatX + Math.sin(time * 1.55) * motionBeat * 3.4;
    const rotX = Math.sin(time * 0.86 + 0.2) * 3.25 - motionBeat * 0.92;
    const rotY = Math.sin(time * 0.74 + 1.3) * -2.75 + motionBeat * 0.34;
    const targetScale = 1 + motionBeat * 0.115 + motionSolar * 0.034 + motionBass * 0.026;
    visualFullscreenMineradioLive.scale += (targetScale - visualFullscreenMineradioLive.scale)
      * (targetScale > visualFullscreenMineradioLive.scale ? 0.46 : 0.16);
    stage.style.transform = `translate3d(${bobX.toFixed(2)}px, ${bobY.toFixed(2)}px, 0) rotateX(${rotX.toFixed(3)}deg) rotateY(${rotY.toFixed(3)}deg) scale(${visualFullscreenMineradioLive.scale.toFixed(4)})`;
    stage.style.filter = `brightness(${(1.04 + motionBeat * 0.12 + motionSolar * 0.05).toFixed(3)}) saturate(${(1.08 + motionBeat * 0.10).toFixed(3)})`;

    const rect = line.getBoundingClientRect();
    visualFullscreenLyricRect = {
      left: rect.left - 12,
      top: rect.top - 12,
      width: rect.width + 24,
      height: rect.height + 24,
      right: rect.right + 12,
      bottom: rect.bottom + 12,
    };
    if (visualSelectedKind === 'fullscreen-lyric') updateVisualSelectionBox();
  }
