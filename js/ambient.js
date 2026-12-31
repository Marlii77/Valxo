// =========================================================================
// AMBIENT CANVAS: KONSTELLATION & LICHT-KOMETEN (NUR LOGIN- & LOCK-SCREEN)
// Nach dem Login (body.app-unlocked) oder bei offenen Modals (body.modal-open)
// wird der Canvas-Loop komplett gestoppt -> 0% Hintergrund-GPU/CPU-Last im Tresor!
// =========================================================================

function readThemeAccentRgb() {
  const styles = getComputedStyle(document.documentElement);
  const parseRgb = (varName, fallback) => {
    const raw = (styles.getPropertyValue(varName) || "").trim();
    const parts = raw.split(",").map((n) => parseInt(n.trim(), 10));
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) return parts;
    return fallback;
  };
  return {
    accent: parseRgb("--accent-rgb", [37, 137, 255]),
    soft: parseRgb("--accent-soft-rgb", [147, 197, 253]),
    sec: parseRgb("--accent-sec-rgb", [56, 189, 248])
  };
}

export function initAmbientCanvas() {
  const canvas = document.getElementById("ambient-canvas");
  if (!canvas || typeof canvas.getContext !== "function") return;

  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let running = false;
  let colors = readThemeAccentRgb();

  const pointer = { x: -9999, y: -9999, active: false };
  const particles = [];
  const comets = [];
  let nextCometAt = performance.now() + 1600;

  function createParticle(randomPos = true) {
    const depth = 0.4 + Math.random() * 0.9;
    return {
      x: randomPos ? Math.random() * width : (Math.random() < 0.5 ? -10 : width + 10),
      y: randomPos ? Math.random() * height : Math.random() * height,
      vx: (Math.random() - 0.5) * 0.36 * depth,
      vy: (-0.12 - Math.random() * 0.22) * depth,
      r: 0.9 + Math.random() * 1.5 * depth,
      baseAlpha: 0.28 + Math.random() * 0.5,
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.015 + Math.random() * 0.025,
      tone: Math.random() < 0.55 ? "soft" : (Math.random() < 0.7 ? "accent" : "sec")
    };
  }

  function spawnComet() {
    const fromLeft = Math.random() < 0.65;
    const startX = fromLeft ? Math.random() * width * 0.65 : width * (0.35 + Math.random() * 0.65);
    const startY = Math.random() * height * 0.42;
    const angle = fromLeft ? (0.38 + Math.random() * 0.28) : (Math.PI - 0.38 - Math.random() * 0.28);
    const speed = 7.5 + Math.random() * 5.2;
    comets.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      len: 95 + Math.random() * 80,
      life: 0,
      maxLife: 48 + Math.random() * 32
    });
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const targetParticles = width < 640 ? 20 : width < 1200 ? 32 : 42;
    while (particles.length < targetParticles) particles.push(createParticle(true));
    if (particles.length > targetParticles) particles.length = targetParticles;
  }

  function shouldRun() {
    return (
      !document.hidden &&
      !document.body.classList.contains("app-unlocked") &&
      !document.body.classList.contains("reduced-motion")
    );
  }

  let lastFrameTime = 0;
  let rgbSyncCounter = 0;
  function frame(now) {
    if (!running) return;
    if (!shouldRun()) {
      stop(true);
      return;
    }

    rafId = requestAnimationFrame(frame);

    const elapsed = lastFrameTime ? (now - lastFrameTime) : 16.667;
    lastFrameTime = now;
    const dt = Math.min(2.2, elapsed / 16.667);

    if (document.documentElement.getAttribute("data-theme") === "rgb") {
      rgbSyncCounter++;
      if (rgbSyncCounter % 8 === 0) colors = readThemeAccentRgb();
    }

    ctx.clearRect(0, 0, width, height);

    const [ar, ag, ab] = colors.accent;
    const [sr, sg, sb] = colors.soft;
    const [cr, cg, cb] = colors.sec;

    const linkDist = width < 640 ? 96 : 134;
    const linkDistSq = linkDist * linkDist;
    const pointerDist = 170;
    const pointerDistSq = pointerDist * pointerDist;

    // 1. Partikel bewegen & zeichnen (nur Login- & Lock-Screen)
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.twinklePhase += p.twinkleSpeed * dt;

      if (p.x < -16) p.x = width + 16;
      else if (p.x > width + 16) p.x = -16;
      if (p.y < -16) p.y = height + 16;
      else if (p.y > height + 16) p.y = -16;

      if (pointer.active) {
        const dx = pointer.x - p.x;
        const dy = pointer.y - p.y;
        const dSq = dx * dx + dy * dy;
        if (dSq > 900 && dSq < pointerDistSq) {
          const factor = (1 - Math.sqrt(dSq) / pointerDist) * 0.012 * dt;
          p.x += dx * factor;
          p.y += dy * factor;
        }
      }

      const twinkle = 0.62 + 0.38 * Math.sin(p.twinklePhase);
      const alpha = p.baseAlpha * twinkle;
      const rgb = p.tone === "soft" ? [sr, sg, sb] : (p.tone === "sec" ? [cr, cg, cb] : [ar, ag, ab]);

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
      ctx.fill();
    }

    // 2. Feine Konstellations-Linien auf Login/Lock-Screen
    ctx.lineWidth = 0.85;
    for (let i = 0; i < particles.length; i++) {
      const a = particles[i];
      for (let j = i + 1; j < particles.length; j++) {
        const b = particles[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < linkDistSq) {
          const alpha = (1 - Math.sqrt(dSq) / linkDist) * 0.22;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = `rgba(${ar}, ${ag}, ${ab}, ${alpha.toFixed(3)})`;
          ctx.stroke();
        }
      }

      if (pointer.active) {
        const dx = a.x - pointer.x;
        const dy = a.y - pointer.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < pointerDistSq) {
          const alpha = (1 - Math.sqrt(dSq) / pointerDist) * 0.35;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.strokeStyle = `rgba(${sr}, ${sg}, ${sb}, ${alpha.toFixed(3)})`;
          ctx.stroke();
        }
      }
    }

    // 3. Leuchtende Sternschnuppen / Licht-Kometen auf Login/Lock-Screen
    if (now >= nextCometAt && comets.length < 2) {
      spawnComet();
      nextCometAt = now + 2600 + Math.random() * 2800;
    }

    for (let i = comets.length - 1; i >= 0; i--) {
      const c = comets[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.life += dt;

      const progress = c.life / c.maxLife;
      if (progress >= 1) {
        comets.splice(i, 1);
        continue;
      }

      const fade = progress < 0.18
        ? progress / 0.18
        : (progress > 0.65 ? (1 - progress) / 0.35 : 1);
      const norm = Math.hypot(c.vx, c.vy) || 1;
      const tailX = c.x - (c.vx / norm) * c.len;
      const tailY = c.y - (c.vy / norm) * c.len;

      const grad = ctx.createLinearGradient(c.x, c.y, tailX, tailY);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(0.85 * fade).toFixed(3)})`);
      grad.addColorStop(0.25, `rgba(${sr}, ${sg}, ${sb}, ${(0.62 * fade).toFixed(3)})`);
      grad.addColorStop(0.65, `rgba(${ar}, ${ag}, ${ab}, ${(0.24 * fade).toFixed(3)})`);
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");

      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(tailX, tailY);
      ctx.strokeStyle = grad;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(c.x, c.y, 1.9, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.9 * fade).toFixed(3)})`;
      ctx.fill();
    }
  }

  function start() {
    if (running || !shouldRun()) return;
    running = true;
    lastFrameTime = 0;
    rafId = requestAnimationFrame(frame);
  }

  function stop(clear = false) {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (clear) {
      ctx.clearRect(0, 0, width, height);
    }
  }

  function syncRunState() {
    if (shouldRun()) start();
    else stop(document.body.classList.contains("app-unlocked"));
  }

  // Sofort auf Login/Lock-Wechsel (body.app-unlocked) oder reduced-motion reagieren
  // (Kein 15-Modal-MutationObserver & kein body.modal-open Full-Page-Style-Recalc mehr!)
  const bodyObserver = new MutationObserver(syncRunState);
  bodyObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"]
  });

  resize();
  syncRunState();

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 140);
  }, { passive: true });

  window.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || !running) return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  }, { passive: true });

  window.addEventListener("pointerleave", () => {
    pointer.active = false;
  }, { passive: true });

  document.addEventListener("visibilitychange", syncRunState);

  // Reagiert sofort auf Theme-Wechsel (data-theme auf <html>)
  const themeObserver = new MutationObserver(() => {
    colors = readThemeAccentRgb();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"]
  });
}
