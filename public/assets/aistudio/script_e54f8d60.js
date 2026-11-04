(() => {
  'use strict';

  /* ================= SETTINGS ================= */
  const CONFIG = {
    eventDate: '2026-11-01T17:00:00+05:00', // event ki date/time (Pakistan time)
    buttonDelay: 2000,                      // video play hone ke 2 sec baad button
    sparkleDelay: (23 / 30) * 1000,         // hero text + sparkles ka delay
    particleCount: 70
  };

  /* ================= ELEMENTS ================= */
  const $ = (id) => document.getElementById(id);
  const container = $('mainContainer');
  const video = $('bgVideo');
  const canvas = $('sparkleCanvas');
  const ctx = canvas.getContext('2d');
  const hint = $('hint');
  const textOverlay = $('textOverlay');

  // HTML mein 2 elements ki id "viewport" hai, isliye class se lete hain.
  // Pehla = bahar ka frame (main), aakhri = andar ka scroller (div).
  const views = document.querySelectorAll('.app-viewport');
  const frame = views[0];
  const scroller = views[views.length - 1];
  const sections = Array.from(scroller.children);
  const btn = document.querySelector('.scroll-btn');

  // Button ko frame ke andar rakho taake 540px column ke sath rahe (window ke sath nahi)
  if (btn && btn.parentElement !== frame) frame.appendChild(btn);

  // Video play hone tak scroll band
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  scroller.classList.add('is-locked');
  scroller.scrollTop = 0;

  let hasStarted = false;
  let begun = false;

  /* ================= SPARKLES ================= */
  const goldColors = ['#FFE57F', '#FFD700', '#FFC107', '#FFF8E1', '#D4AF37'];
  const particles = [];
  let running = false, heroVisible = true, raf = 0;

  function resizeCanvas() {
    canvas.width = container.clientWidth;
    canvas.height = container.clientHeight;
    particles.forEach((p) => p.reset());
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  class Sparkle {
    constructor() { this.reset(); }
    reset() {
      this.zone = Math.random() < 0.5 ? 'topRight' : 'bottomLeft';
      if (this.zone === 'topRight') {
        this.x = canvas.width * (0.55 + Math.random() * 0.45);
        this.y = canvas.height * (Math.random() * 0.45);
      } else {
        this.x = canvas.width * (Math.random() * 0.45);
        this.y = canvas.height * (0.55 + Math.random() * 0.45);
      }
      this.size = Math.random() * 2.5 + 0.5;
      this.color = goldColors[Math.floor(Math.random() * goldColors.length)];
      this.opacity = Math.random();
      this.speedOpacity = Math.random() * 0.03 + 0.008;
      this.fadeDirection = Math.random() < 0.5 ? 1 : -1;
      this.vx = (Math.random() - 0.5) * 0.3;
      this.vy = (Math.random() - 0.5) * 0.3;
    }
    update() {
      this.opacity += this.speedOpacity * this.fadeDirection;
      if (this.opacity >= 1) { this.opacity = 1; this.fadeDirection = -1; }
      else if (this.opacity <= 0) { this.reset(); }
      this.x += this.vx;
      this.y += this.vy;
    }
    draw() {
      ctx.save();
      ctx.globalAlpha = this.opacity;
      ctx.fillStyle = this.color;
      ctx.shadowBlur = this.size * 3;
      ctx.shadowColor = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function loop() {
    if (!running || !heroVisible) { raf = 0; return; }   // hero screen se bahar = animation band
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach((p) => { p.update(); p.draw(); });
    raf = requestAnimationFrame(loop);
  }
  function kick() { if (running && heroVisible && !raf) raf = requestAnimationFrame(loop); }

  function initSparkles() {
    if (running) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const count = reduce ? 25 : CONFIG.particleCount;
    for (let i = 0; i < count; i++) particles.push(new Sparkle());
    running = true;
    kick();
  }

  /* ================= SCROLL REVEAL (video ke baad) ================= */
  const CONTENT_SELECTOR =
    '.rise-content, .date-content-wrapper, .countdown-content-wrapper, .celebration-content-wrapper, ' +
    '.schedule-content-wrapper, .venue-content-wrapper, .attire-content-wrapper, .final-content-wrapper';

  function startObservers() {
    const reveal = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const content = entry.target.querySelector(CONTENT_SELECTOR);
        if (content) content.classList.add('in-view');
        reveal.unobserve(entry.target);
      });
    }, { root: scroller, threshold: 0.2 });
    sections.forEach((s) => reveal.observe(s));

    new IntersectionObserver((entries) => {
      heroVisible = entries[0].isIntersecting;
      kick();
    }, { root: scroller, threshold: 0.05 }).observe(container);
  }

  /* ================= COUNTDOWN ================= */
  function startCountdown() {
    const nums = document.querySelectorAll('.timer-num');   // days, hours, minutes, seconds
    if (nums.length < 4) return;
    const target = new Date(CONFIG.eventDate).getTime();
    const pad = (n) => String(n).padStart(2, '0');
    const tick = () => {
      const s = Math.max(0, Math.floor((target - Date.now()) / 1000));
      const vals = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
      nums.forEach((el, i) => { const t = pad(vals[i]); if (el.textContent !== t) el.textContent = t; });
    };
    tick();
    setInterval(tick, 1000);
  }

  /* ================= SCROLL BUTTON ================= */
  function updateButton() {
    if (!btn) return;
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 40;
    btn.classList.toggle('at-end', atEnd);
  }
  let ticking = false;
  scroller.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { updateButton(); ticking = false; });
  }, { passive: true });

  if (btn) {
    btn.addEventListener('click', () => {
      const y = scroller.scrollTop;
      const next = sections.find((s) => s.offsetTop > y + 5);
      if (next) scroller.scrollTo({ top: next.offsetTop, behavior: 'smooth' });
    });
  }

  function revealButton() {
    scroller.classList.remove('is-locked');   // ab scroll allowed
    if (btn) btn.classList.add('show');
    updateButton();
  }

  /* ================= START (tap -> video -> baqi sab) ================= */
  function begin() {
    if (begun) return;
    begun = true;
    document.body.classList.add('invite-started');
    startObservers();
    startCountdown();
    setTimeout(() => { textOverlay.classList.add('animate-breath'); initSparkles(); }, CONFIG.sparkleDelay);
    setTimeout(revealButton, CONFIG.buttonDelay);
  }

  function failStart() {
    hasStarted = false;               // dobara tap karne do
    hint.style.opacity = '1';
  }

  container.addEventListener('click', () => {
    if (hasStarted) return;
    hasStarted = true;
    hint.style.opacity = '0';

    const p = video.play();
    if (p && typeof p.then === 'function') {
      p.then(begin).catch(() => { video.error ? begin() : failStart(); });
    } else {
      begin();
    }
  });

  // Video file load na ho to bhi invitation atke nahi
  video.addEventListener('error', () => { if (hasStarted) begin(); });
})();