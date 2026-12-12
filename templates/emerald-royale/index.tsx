import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RsvpInitialData, RsvpPartyPayload, TemplateComponentProps, TemplateEvent } from '../types';
import { getMainEventInfo } from '../_shared/mainEventUtils';
import { ASSETS, SHOW_ATTIRE } from './assets';
import emeraldCss from './emerald.css?inline';
import emeraldExtraCss from './emerald-extra.css?inline';

const GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cinzel:wght@400;600&family=Great+Vibes&family=Montserrat:wght@300;400;500&family=Playfair+Display:ital,wght@0,400;1,400&display=swap';

function getOrdinalSuffix(dayNum: number): string {
  if (dayNum >= 11 && dayNum <= 13) return 'TH';
  switch (dayNum % 10) {
    case 1:
      return 'ST';
    case 2:
      return 'ND';
    case 3:
      return 'RD';
    default:
      return 'TH';
  }
}

function formatFooterDateEn(d: Date): string {
  const dayNum = parseInt(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', day: 'numeric' }).format(d),
    10
  );
  const suffix = getOrdinalSuffix(dayNum);
  const month = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', month: 'long' })
    .format(d)
    .toUpperCase();
  const year = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', year: 'numeric' }).format(d);
  return `${dayNum}${suffix} ${month} ${year}`;
}

export const EmeraldRoyaleThumbnail: React.FC<{ className?: string }> = ({ className = 'w-full h-48' }) => {
  return (
    <div
      className={`relative overflow-hidden rounded-xl bg-gradient-to-b from-[#064E3B] via-[#043324] to-[#022419] flex items-center justify-center p-4 border border-[#D4AF37]/60 ${className}`}
    >
      <svg className="w-28 h-28" viewBox="0 0 100 100" fill="none">
        <rect x="10" y="10" width="80" height="80" rx="8" stroke="#D4AF37" strokeWidth="1.5" />
        <rect x="15" y="15" width="70" height="70" rx="4" stroke="#D4AF37" strokeWidth="0.75" strokeDasharray="2 2" />
        <circle cx="50" cy="50" r="14" fill="#064E3B" stroke="#D4AF37" strokeWidth="1" />
        <circle cx="50" cy="50" r="6" fill="#D4AF37" />
      </svg>
      <div className="absolute bottom-2 text-center">
        <span className="text-[10px] font-bold text-[#D4AF37] tracking-widest uppercase font-mono bg-[#022419]/90 px-2.5 py-0.5 rounded border border-[#D4AF37]/50">
          D01 • Emerald
        </span>
      </div>
    </div>
  );
};

function parseEventDate(event?: TemplateEvent, fallbackWeddingDate?: string): Date {
  if (event?.startsAt) {
    const d = new Date(event.startsAt);
    if (!isNaN(d.getTime())) return d;
  }

  if (event?.date) {
    const d = new Date(event.date);
    if (!isNaN(d.getTime())) return d;

    const ymdMatch = event.date.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (ymdMatch) {
      const timeMatch = event.time?.match(/(\d{1,2}):(\d{2})/);
      const hours = timeMatch ? timeMatch[1].padStart(2, '0') : '18';
      const minutes = timeMatch ? timeMatch[2] : '00';
      return new Date(`${ymdMatch[1]}-${ymdMatch[2]}-${ymdMatch[3]}T${hours}:${minutes}:00+05:00`);
    }
  }

  if (fallbackWeddingDate) {
    const d = new Date(fallbackWeddingDate);
    if (!isNaN(d.getTime())) return d;
  }

  return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
}

function formatSelectedDateInfo(dateObj: Date) {
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    day: '2-digit',
  }).format(dateObj);

  const monthUpper = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    month: 'long',
  })
    .format(dateObj)
    .toUpperCase();

  const year = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
  }).format(dateObj);

  const weekdayEn = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    weekday: 'long',
  })
    .format(dateObj)
    .toUpperCase();

  const timeEn = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(dateObj);

  return {
    date: dateObj,
    targetTimestamp: dateObj.getTime(),
    day,
    monthUpper,
    year,
    weekdayEn,
    timeEn,
    footerDateStr: formatFooterDateEn(dateObj),
  };
}

function getNavEventLabel(evt: TemplateEvent): string {
  if (evt.name === 'Shaadi (Nikah + Barat)') return 'Shaadi';
  return evt.name;
}

export const EmeraldRoyaleTemplate: React.FC<TemplateComponentProps> = ({ data, guestName, rsvp }) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const textOverlayRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});

  const mainEvent = useMemo(() => getMainEventInfo(data), [data]);

  const sortedEvents = useMemo(() => {
    const raw = [...(data.events || [])];
    return raw.sort((a, b) => {
      const ta = parseEventDate(a, data.weddingDate).getTime();
      const tb = parseEventDate(b, data.weddingDate).getTime();
      return ta - tb;
    });
  }, [data.events, data.weddingDate]);

  const defaultEventIndex = useMemo(() => {
    if (sortedEvents.length === 0) return 0;
    const now = Date.now();
    const upcomingIdx = sortedEvents.findIndex(
      (evt) => parseEventDate(evt, data.weddingDate).getTime() >= now
    );
    return upcomingIdx >= 0 ? upcomingIdx : sortedEvents.length - 1;
  }, [sortedEvents, data.weddingDate]);

  const [selectedEventIndex, setSelectedEventIndex] = useState<number>(defaultEventIndex);

  useEffect(() => {
    setSelectedEventIndex(defaultEventIndex);
  }, [defaultEventIndex]);

  const activeIndex =
    sortedEvents.length > 0 ? Math.min(Math.max(selectedEventIndex, 0), sortedEvents.length - 1) : 0;
  const selectedEvent = sortedEvents[activeIndex];

  const selectedEventInfo = useMemo(() => {
    if (selectedEvent) {
      return formatSelectedDateInfo(parseEventDate(selectedEvent, data.weddingDate));
    }
    return formatSelectedDateInfo(mainEvent.date);
  }, [selectedEvent, data.weddingDate, mainEvent.date]);

  const targetTimestampRef = useRef<number>(selectedEventInfo.targetTimestamp);
  const countdownTickRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    targetTimestampRef.current = selectedEventInfo.targetTimestamp;
    countdownTickRef.current?.();
  }, [selectedEventInfo.targetTimestamp]);

  const groomUpper = (data.coupleNames.groom || '').toUpperCase();
  const brideUpper = (data.coupleNames.bride || '').toUpperCase();
  const groomFatherUpper = (data.groomFatherName || '').toUpperCase();
  const brideFatherUpper = (data.brideFatherName || '').toUpperCase();
  const guestDisplay = (guestName && guestName.trim()) || 'Respected Guest';

  // Reset failed images map if events change
  useEffect(() => {
    setFailedImageUrls({});
  }, [data.events]);

  // RSVP state (when rsvp prop is supplied)
  const [rsvpView, setRsvpView] = useState<'form' | 'summary'>(() =>
    rsvp?.initial ? 'summary' : 'form'
  );
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [savedResponse, setSavedResponse] = useState<RsvpInitialData | null>(() => rsvp?.initial || null);

  const [rsvpAttending, setRsvpAttending] = useState<boolean | null>(() =>
    rsvp?.initial ? rsvp.initial.attending : null
  );
  const [rsvpGuestName, setRsvpGuestName] = useState<string>(() =>
    rsvp?.initial?.guestName ?? rsvp?.guestName ?? ''
  );
  const [rsvpMessage, setRsvpMessage] = useState<string>(() => rsvp?.initial?.message ?? '');
  const [rsvpPartyMode, setRsvpPartyMode] = useState<'none' | 'count' | 'family'>(
    () => rsvp?.initial?.party?.mode ?? 'none'
  );
  const [rsvpPartyCount, setRsvpPartyCount] = useState<string>(() =>
    rsvp?.initial?.party?.mode === 'count' && rsvp.initial.party.count
      ? String(rsvp.initial.party.count)
      : '1'
  );
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const [rsvpSending, setRsvpSending] = useState(false);

  useEffect(() => {
    if (!rsvp) return;
    if (rsvp.initial) {
      setSavedResponse(rsvp.initial);
      setRsvpAttending(rsvp.initial.attending);
      setRsvpGuestName(rsvp.initial.guestName || rsvp.guestName || '');
      setRsvpMessage(rsvp.initial.message || '');
      setRsvpPartyMode(rsvp.initial.party?.mode || 'none');
      setRsvpPartyCount(
        rsvp.initial.party?.mode === 'count' && rsvp.initial.party.count
          ? String(rsvp.initial.party.count)
          : '1'
      );
      setRsvpView('summary');
      setJustSubmitted(false);
    } else {
      setSavedResponse(null);
      setRsvpAttending(null);
      setRsvpGuestName(rsvp.guestName ?? '');
      setRsvpMessage('');
      setRsvpPartyMode('none');
      setRsvpPartyCount('1');
      setRsvpView('form');
      setJustSubmitted(false);
    }
    setRsvpError(null);
  }, [rsvp?.initial, rsvp?.guestName]);

  const handleFieldFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    window.setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 220);
  };

  const handleRsvpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rsvp || rsvpSending) return;
    setRsvpError(null);

    if (rsvpAttending === null) {
      setRsvpError('Please choose whether you can attend.');
      return;
    }

    const cleanName = rsvpGuestName.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!cleanName) {
      setRsvpError('Please enter your name.');
      return;
    }
    if (cleanName.length > 80) {
      setRsvpError('Name cannot exceed 80 characters.');
      return;
    }

    const cleanMessage = rsvpMessage.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (cleanMessage.length > 300) {
      setRsvpError('Message cannot exceed 300 characters.');
      return;
    }

    let party: RsvpPartyPayload = { mode: rsvpPartyMode };
    if (rsvpPartyMode === 'count') {
      const parsedCount = Number(rsvpPartyCount);
      if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 20) {
        setRsvpError('Please enter a number of guests between 1 and 20.');
        return;
      }
      party = { mode: 'count', count: parsedCount };
    }

    setRsvpSending(true);
    try {
      const result = await rsvp.submit({
        guestName: cleanName,
        ...(cleanMessage ? { message: cleanMessage } : {}),
        attending: rsvpAttending,
        party,
      });

      if (!result.ok) {
        setRsvpError(result.error || 'Could not send your response. Please try again.');
        return;
      }

      const nextSaved: RsvpInitialData = {
        guestName: cleanName,
        message: cleanMessage,
        attending: rsvpAttending,
        party,
      };
      setSavedResponse(nextSaved);
      setGuestStateFromSaved(nextSaved);
      setJustSubmitted(true);
      setRsvpView('summary');
    } finally {
      setRsvpSending(false);
    }
  };

  const setGuestStateFromSaved = (saved: RsvpInitialData) => {
    setRsvpAttending(saved.attending);
    setRsvpGuestName(saved.guestName);
    setRsvpMessage(saved.message || '');
    setRsvpPartyMode(saved.party?.mode || 'none');
    setRsvpPartyCount(
      saved.party?.mode === 'count' && saved.party.count ? String(saved.party.count) : '1'
    );
  };

  // Google Fonts link in document.head while mounted
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = GOOGLE_FONTS_URL;
    document.head.appendChild(link);
    return () => {
      link.remove();
    };
  }, []);

  // Attach open shadow root with <style> and <div style="display: contents">
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });

    let portalEl = shadow.querySelector('div[data-er-portal]') as HTMLDivElement | null;

    let styleEl = shadow.querySelector('style[data-er-style]') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.setAttribute('data-er-style', 'true');
      shadow.insertBefore(styleEl, portalEl);
    }
    styleEl.textContent = emeraldCss;

    let extraStyleEl = shadow.querySelector('style[data-er-extra-style]') as HTMLStyleElement | null;
    if (!extraStyleEl) {
      extraStyleEl = document.createElement('style');
      extraStyleEl.setAttribute('data-er-extra-style', 'true');
      shadow.insertBefore(extraStyleEl, portalEl);
    }
    extraStyleEl.textContent = emeraldExtraCss;

    if (!portalEl) {
      portalEl = document.createElement('div');
      portalEl.setAttribute('data-er-portal', 'true');
      portalEl.style.display = 'contents';
      shadow.appendChild(portalEl);
    }

    setPortalContainer(portalEl);
  }, []);

  // Preload background MP3 when musicUrl is set; pause on hide and clean up on change/unmount
  useEffect(() => {
    const url = data.musicUrl?.trim();
    if (!url) {
      audioRef.current = null;
      return;
    }

    const a = new Audio();
    a.preload = 'auto';
    a.loop = true;
    a.src = url;
    audioRef.current = a;

    let wasPlayingBeforeHide = false;
    const onVisibilityChange = () => {
      const currentAudio = audioRef.current;
      if (!currentAudio) return;

      if (document.visibilityState === 'hidden') {
        wasPlayingBeforeHide = !currentAudio.paused && !currentAudio.ended;
        if (wasPlayingBeforeHide) {
          currentAudio.pause();
        }
      } else if (document.visibilityState === 'visible') {
        if (wasPlayingBeforeHide) {
          wasPlayingBeforeHide = false;
          try {
            const playPromise = currentAudio.play();
            if (playPromise && typeof playPromise.catch === 'function') {
              playPromise.catch(() => {});
            }
          } catch {
            // ignore playback resume errors
          }
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      a.pause();
      a.removeAttribute('src');
      a.load();
      if (audioRef.current === a) {
        audioRef.current = null;
      }
    };
  }, [data.musicUrl]);

  // Port of original script.js (runs after portal mounts)
  useEffect(() => {
    if (!portalContainer) return;

    const host = hostRef.current;
    const container = containerRef.current;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const hint = hintRef.current;
    const textOverlay = textOverlayRef.current;
    const scroller = scrollerRef.current;
    const btn = btnRef.current;
    const navEl = navRef.current;

    if (!host || !container || !video || !canvas || !hint || !textOverlay || !scroller) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sections = Array.from(scroller.children) as HTMLElement[];

    /* ================= SETTINGS ================= */
    const CONFIG = {
      buttonDelay: 2000,
      sparkleDelay: (23 / 30) * 1000,
      particleCount: 70,
    };

    const prevScrollRestoration = 'scrollRestoration' in history ? history.scrollRestoration : null;
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    scroller.classList.add('is-locked');
    scroller.scrollTop = 0;

    let hasStarted = false;
    let begun = false;

    let sparkleTimer: number | undefined;
    let buttonTimer: number | undefined;
    let countdownInterval: number | undefined;
    let revealObserver: IntersectionObserver | null = null;
    let heroObserver: IntersectionObserver | null = null;
    let scrollRaf = 0;

    /* ================= SPARKLES ================= */
    const goldColors = ['#FFE57F', '#FFD700', '#FFC107', '#FFF8E1', '#D4AF37'];
    const particles: Sparkle[] = [];
    let running = false;
    let heroVisible = true;
    let raf = 0;

    class Sparkle {
      zone: 'topRight' | 'bottomLeft' = 'topRight';
      x = 0;
      y = 0;
      size = 1;
      color = '#FFD700';
      opacity = 0;
      speedOpacity = 0.01;
      fadeDirection = 1;
      vx = 0;
      vy = 0;

      constructor() {
        this.reset();
      }

      reset() {
        if (!canvas) return;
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
        if (this.opacity >= 1) {
          this.opacity = 1;
          this.fadeDirection = -1;
        } else if (this.opacity <= 0) {
          this.reset();
        }
        this.x += this.vx;
        this.y += this.vy;
      }

      draw() {
        if (!ctx) return;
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

    function resizeCanvas() {
      if (!canvas || !container) return;
      canvas.width = container.clientWidth;
      canvas.height = container.clientHeight;
      particles.forEach((p) => p.reset());
    }
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    function loop() {
      if (!running || !heroVisible || !ctx || !canvas) {
        raf = 0;
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.update();
        p.draw();
      });
      raf = requestAnimationFrame(loop);
    }

    function kick() {
      if (running && heroVisible && !raf) raf = requestAnimationFrame(loop);
    }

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
      revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const content = entry.target.querySelector(CONTENT_SELECTOR);
            if (content) content.classList.add('in-view');
            revealObserver?.unobserve(entry.target);
          });
        },
        { root: scroller, threshold: 0.2 }
      );
      sections.forEach((s) => revealObserver?.observe(s));

      heroObserver = new IntersectionObserver(
        (entries) => {
          heroVisible = entries[0].isIntersecting;
          kick();
        },
        { root: scroller, threshold: 0.05 }
      );
      if (container) heroObserver.observe(container);
    }

    /* ================= COUNTDOWN ================= */
    function startCountdown() {
      if (!scroller) return;
      const nums = scroller.querySelectorAll('.timer-num');
      if (nums.length < 4) return;
      const pad = (n: number) => String(n).padStart(2, '0');
      const tick = () => {
        const target = targetTimestampRef.current;
        const s = Math.max(0, Math.floor((target - Date.now()) / 1000));
        const vals = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
        nums.forEach((el, i) => {
          const t = pad(vals[i]);
          if (el.textContent !== t) el.textContent = t;
        });
      };
      countdownTickRef.current = tick;
      tick();
      countdownInterval = window.setInterval(tick, 1000);
    }

    /* ================= SCROLL BUTTON & TOP EVENT NAVBAR ================= */
    function updateButton() {
      if (!btn || !scroller) return;
      const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 40;
      btn.classList.toggle('at-end', atEnd);
    }

    function updateNavbar() {
      if (!navEl || !scroller || !container) return;
      const heroHeight = container.offsetHeight || scroller.clientHeight || 600;
      const showNav = begun && scroller.scrollTop > heroHeight * 0.45;
      navEl.classList.toggle('is-visible', showNav);
    }

    let ticking = false;
    function onScroll() {
      if (ticking) return;
      ticking = true;
      scrollRaf = requestAnimationFrame(() => {
        updateButton();
        updateNavbar();
        ticking = false;
      });
    }
    scroller.addEventListener('scroll', onScroll, { passive: true });

    function onBtnClick() {
      if (!scroller) return;
      const y = scroller.scrollTop;
      const next = sections.find((s) => s.offsetTop > y + 5);
      if (next) scroller.scrollTo({ top: next.offsetTop, behavior: 'smooth' });
    }
    if (btn) {
      btn.addEventListener('click', onBtnClick);
    }

    function revealButton() {
      if (!scroller) return;
      scroller.classList.remove('is-locked');
      if (btn) btn.classList.add('show');
      updateButton();
      updateNavbar();
    }

    /* ================= START (tap -> video -> baqi sab) ================= */
    function begin() {
      if (begun) return;
      begun = true;
      host?.classList.add('invite-started');
      startObservers();
      startCountdown();
      updateNavbar();
      sparkleTimer = window.setTimeout(() => {
        textOverlay?.classList.add('animate-breath');
        initSparkles();
      }, CONFIG.sparkleDelay);
      buttonTimer = window.setTimeout(revealButton, CONFIG.buttonDelay);
    }

    function failStart() {
      hasStarted = false;
      if (hint) hint.style.opacity = '1';
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        try {
          audio.currentTime = 0;
        } catch {
          // ignore if audio metadata has not loaded yet
        }
      }
    }

    function onContainerClick() {
      if (hasStarted) return;
      hasStarted = true;
      if (hint) hint.style.opacity = '0';

      const audio = audioRef.current;
      if (audio) {
        try {
          const ap = audio.play();
          if (ap && typeof ap.catch === 'function') {
            ap.catch(() => {});
          }
        } catch {
          // audio errors must never affect the video or invitation startup
        }
      }

      const p = video?.play();
      if (p && typeof p.then === 'function') {
        p.then(begin).catch(() => {
          video?.error ? begin() : failStart();
        });
      } else {
        begin();
      }
    }

    function onVideoError() {
      if (hasStarted) begin();
    }

    container.addEventListener('click', onContainerClick);
    video.addEventListener('error', onVideoError);

    return () => {
      running = false;
      countdownTickRef.current = null;
      window.removeEventListener('resize', resizeCanvas);
      if (raf) cancelAnimationFrame(raf);
      if (scrollRaf) cancelAnimationFrame(scrollRaf);
      if (sparkleTimer !== undefined) clearTimeout(sparkleTimer);
      if (buttonTimer !== undefined) clearTimeout(buttonTimer);
      if (countdownInterval !== undefined) clearInterval(countdownInterval);
      if (revealObserver) revealObserver.disconnect();
      if (heroObserver) heroObserver.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      if (btn) btn.removeEventListener('click', onBtnClick);
      container.removeEventListener('click', onContainerClick);
      video.removeEventListener('error', onVideoError);

      scroller.classList.remove('is-locked');
      if (btn) btn.classList.remove('show', 'at-end');
      if (navEl) navEl.classList.remove('is-visible');
      textOverlay.classList.remove('animate-breath');
      hint.style.opacity = '';
      host.classList.remove('invite-started');

      if (prevScrollRestoration !== null && 'scrollRestoration' in history) {
        history.scrollRestoration = prevScrollRestoration;
      }
    };
  }, [portalContainer, data.schedule?.length, sortedEvents.length, Boolean(rsvp)]);

  const rawVenueImgUrl = selectedEvent?.venueImageUrl?.trim() || null;
  const hasUploadedVenueImg = Boolean(rawVenueImgUrl) && !failedImageUrls[rawVenueImgUrl!];
  const venueImgSrc = hasUploadedVenueImg ? rawVenueImgUrl! : ASSETS.venueIllustration;

  const markup = (
    <main className="app-viewport" id="viewport">
      <div className="app-viewport" id="viewport" ref={scrollerRef}>
        {/* SECTION 1: HERO (naam + walidain + message, no date, guest name at bottom) */}
        <div className="hero-section" id="mainContainer" ref={containerRef}>
          <video id="bgVideo" className="bg-video" playsInline muted ref={videoRef}>
            <source src={ASSETS.video} type="video/mp4" />
          </video>

          <canvas id="sparkleCanvas" ref={canvasRef} />
          <div className="click-hint" id="hint" ref={hintRef}>
            Tap to Open
          </div>

          <div className="text-overlay" id="textOverlay" ref={textOverlayRef}>
            <div className="header-tag">WEDDING INVITATION</div>
            <div className="save-the-date">
              <span className="line1">Save</span>
              <span className="line2">Date</span>
            </div>
            <div className="couples-names">
              <span className="name">{groomUpper}</span>
              <span className="and">And</span>
              <span className="name">{brideUpper}</span>
            </div>
            <div
              className="parents-names"
              style={{ textAlign: 'center', margin: '15px 0', fontSize: '0.95rem', letterSpacing: '1px' }}
            >
              <div className="son-of">Son of Mr &amp; Mrs {groomFatherUpper}</div>
              <div className="daughter-of" style={{ marginTop: '5px' }}>
                Daughter of Mr &amp; Mrs {brideFatherUpper}
              </div>
            </div>
            <div className="date-quote-container">
              <div className="quote-box">
                Two families united in blessings, two hearts bound by destiny to walk this beautiful journey together.
              </div>
            </div>
            <div className="footer-details">
              <div className="guest-invite-label">CORDIALLY INVITING</div>
              <div className="guest-invite-name">{guestDisplay}</div>
            </div>
          </div>
        </div>

        {/* SECTION 2: BLESSING */}
        <div className="blessing-section" id="blessingSection">
          <div className="circle-frame" />

          <div className="rise-content" id="riseContent">
            <div className="bismillah-tag">IN THE NAME OF ALLAH</div>

            <div className="arabic-calligraphy">بِسْمِ اللهِ الرَّحْمٰنِ الرَّحِيْمِ</div>

            <div className="divider-line">
              <div className="diamond" />
            </div>

            <div className="main-heading">
              With love,{' '}
              <span>we begin.</span>
            </div>

            <p className="sub-text">
              In the name of Allah, we begin a beautiful journey and invite you to share this precious moment with us.
            </p>
          </div>

          <img src={ASSETS.flower} alt="Floral Decoration" className="flower-watermark" />
        </div>

        {/* SECTION 3: DATE (selected event's date) */}
        <section className="date-section" id="dateSection">
          <div className="date-content-wrapper" id="dateContent">
            <img src={ASSETS.flower} alt="Floral Decoration" className="flower-top-right" />

            <div className="double-border-box">
              <div className="save-tag">
                {selectedEvent ? `${getNavEventLabel(selectedEvent).toUpperCase()} · SAVE THE DATE` : 'SAVE THE DATE'}
              </div>

              <div className="date-divider-line">
                <span className="calendar-icon">📅</span>
              </div>

              <div className="large-date-num">{selectedEventInfo.day}</div>

              <div className="month-title">{selectedEventInfo.monthUpper}</div>

              <div className="year-title">{selectedEventInfo.year}</div>

              <div className="small-divider" />

              <div className="day-time-info">
                {selectedEventInfo.weekdayEn} &nbsp;·&nbsp; {selectedEventInfo.timeEn}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: COUNTDOWN (selected event's countdown) */}
        <section className="countdown-section" id="countdownSection">
          <div className="countdown-content-wrapper" id="countdownContent">
            <img src={ASSETS.ribbon} alt="Ribbon Decoration" className="ribbon-watermark" />

            <div className="countdown-top-tag">
              {selectedEvent
                ? `UNTIL ${getNavEventLabel(selectedEvent).toUpperCase()} BEGINS`
                : 'UNTIL FOREVER BEGINS'}
            </div>

            <div className="countdown-main-heading">
              Counting
              <span>the days.</span>
            </div>

            <div className="timer-grid">
              <div className="timer-box">
                <div className="timer-line-top" />
                <div className="timer-num">00</div>
                <div className="timer-label">DAYS</div>
                <div className="timer-line-bottom" />
              </div>

              <div className="timer-box">
                <div className="timer-line-top" />
                <div className="timer-num">00</div>
                <div className="timer-label">HOURS</div>
                <div className="timer-line-bottom" />
              </div>

              <div className="timer-box">
                <div className="timer-line-top" />
                <div className="timer-num">00</div>
                <div className="timer-label">MINUTES</div>
                <div className="timer-line-bottom" />
              </div>

              <div className="timer-box">
                <div className="timer-line-top" />
                <div className="timer-num">00</div>
                <div className="timer-label">SECONDS</div>
                <div className="timer-line-bottom" />
              </div>
            </div>

            <img src={ASSETS.bloons} alt="Balloons Decoration" className="bloons-watermark" />
          </div>
        </section>

        {/* SECTION 5: CELEBRATION */}
        <section className="celebration-section" id="celebrationSection">
          <div className="celebration-content-wrapper" id="celebrationContent">
            <img src={ASSETS.butterfly} alt="Butterfly" className="flying-butterfly" />

            <div className="heart-circle-frame">
              <div className="heart-icon">♥</div>
            </div>

            <div className="celebration-tag">THE CELEBRATION</div>

            <h2 className="celebration-heading">
              Come celebrate
              <span>with us.</span>
            </h2>

            <img src={ASSETS.bloons} alt="Decoration" className="bloons-right-accent" />

            <p className="celebration-subtext">
              Your presence will make our happiness complete and<br />
              our celebration unforgettable.
            </p>

            <div className="celebration-icons-row">
              <div className="icon-item">
                <span className="icon-symbol">♡</span>
                <span className="icon-text">LOVE</span>
              </div>
              <div className="icon-item">
                <span className="icon-symbol">✦</span>
                <span className="icon-text">JOY</span>
              </div>
              <div className="icon-item">
                <span className="icon-symbol">∞</span>
                <span className="icon-text">FOREVER</span>
              </div>
            </div>

            <img src={ASSETS.flower} alt="Flowers" className="celebration-flower-left" />
          </div>
        </section>

        {/* SECTION 6: THE SCHEDULE (admin custom items) */}
        {data.schedule && data.schedule.length > 0 && (
          <section className="schedule-section" id="scheduleSection">
            <div className="schedule-content-wrapper" id="scheduleContent">
              <div className="schedule-top-tag">CEREMONY DAY · {selectedEventInfo.weekdayEn}</div>

              <h2 className="schedule-main-heading">
                The
                <span>Schedule</span>
              </h2>

              <div className="timeline-container">
                <div className="timeline-line" />

                {data.schedule.map((item, idx) => (
                  <div key={idx} className="timeline-item">
                    <div className="timeline-dot" />
                    <div className="timeline-content">
                      <div className="timeline-time">{item.time}</div>
                      <div className="timeline-title">{item.title}</div>
                    </div>
                  </div>
                ))}
              </div>

              <img src={ASSETS.ribbon} alt="Ribbon Decoration" className="schedule-ribbon-right" />
            </div>
          </section>
        )}

        {/* SECTION 7: OUR VENUE (selected event's venue) */}
        {selectedEvent && (
          <section className="venue-section" id="venueSection">
            <div className="venue-content-wrapper" id="venueContent">
              <img src={ASSETS.flower} alt="Floral Decoration" className="venue-flower-top-right" />
              <img src={ASSETS.bloons} alt="Balloons Decoration" className="venue-bloons-left" />

              <h2 className="venue-main-heading">
                Our
                <span>Venue</span>
              </h2>

              {hasUploadedVenueImg ? (
                <img
                  src={venueImgSrc}
                  alt="Venue Farmhouse"
                  className="venue-illustration"
                  style={{ aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: '12px' }}
                  onError={() =>
                    setFailedImageUrls((prev) => ({
                      ...prev,
                      [rawVenueImgUrl!]: true,
                    }))
                  }
                />
              ) : (
                <img src={venueImgSrc} alt="Venue Farmhouse" className="venue-illustration" />
              )}

              <div className="venue-name">{selectedEvent.venueName}</div>

              {selectedEvent.venueAddress && <div className="venue-address">{selectedEvent.venueAddress}</div>}

              {selectedEvent.googleMapsUrl && (
                <a
                  href={selectedEvent.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="view-location-link"
                >
                  <span className="location-icon">📍</span> VIEW LOCATION
                </a>
              )}
            </div>
          </section>
        )}

        {/* FORMAL ATTIRE */}
        {SHOW_ATTIRE && (
          <section className="attire-section" id="attireSection">
            <div className="attire-content-wrapper" id="attireContent">
              <div className="attire-top-tag">DRESS BEAUTIFULLY</div>

              <h2 className="attire-main-heading">
                Formal
                <span>Attire</span>
              </h2>

              <div className="attire-border-box">
                <div className="attire-icon-circle">
                  <span className="sparkle-symbol">✨</span>
                </div>

                <div className="dress-code-title">Elegant Formal</div>

                <p className="dress-code-desc">
                  We invite you to dress in your finest formal attire and celebrate the evening with us in style.
                </p>

                <div className="attire-specs">
                  <div className="spec-row">
                    <strong>Men:</strong> Suits
                  </div>
                  <div className="spec-row">
                    <strong>Women:</strong> Sarees
                  </div>
                </div>
              </div>

              <img src={ASSETS.flower} alt="Floral Decoration" className="attire-flower-left" />
              <img src={ASSETS.ribbon} alt="Ribbon Decoration" className="attire-ribbon-right" />
            </div>
          </section>
        )}

        {/* SECTION 8: FINAL BLESSING & DU'A */}
        <section className="final-section" id="finalSection">
          <div className="final-content-wrapper" id="finalContent">
            <div className="final-top-tag">WE WOULD LOVE TO SEE YOU</div>

            <div className="final-divider">
              <span className="line-side" />
              <span className="heart-symbol">♥</span>
              <span className="line-side" />
            </div>

            <p className="final-blessing-text">
              May Allah bless this union with love and mercy, ease every path you walk together, and make your home one
              of comfort, patience, and gratitude.
            </p>

            <div className="final-arabic-dua">
              <span className="dua-icon-left">🤍</span>
              اللّهُمَّ بَارِكْ لَهُمَا وَبَارِكْ عَلَيْهِمَا
              <span className="dua-icon-right">🤍</span>
            </div>

            <div className="final-dua-translation">— O Allah, bless them and bless their union</div>

            <div className="final-footer-info">
              {groomUpper} &amp; {brideUpper} &nbsp;·&nbsp; {selectedEventInfo.weekdayEn} &nbsp;·&nbsp;{' '}
              {selectedEventInfo.footerDateStr}
            </div>

            <img src={ASSETS.flower} alt="Floral Decoration" className="final-flower-left" />
            <img src={ASSETS.bloons} alt="Balloons" className="final-bloons-top-left" />
            <img src={ASSETS.bloons} alt="Balloons" className="final-bloons-bottom-right" />
          </div>
        </section>

        {/* SECTION 9: RSVP (rendered only when rsvp prop is provided) */}
        {rsvp && (
          <section className="ev-rsvp-section" id="rsvpSection">
            <div className="ev-rsvp-content">
              <div className="ev-rsvp-tag">RESPOND BY REPLY</div>
              <h2 className="ev-rsvp-heading">RSVP</h2>
              <p className="ev-rsvp-subtitle">Kindly let us know</p>

              <div className="ev-rsvp-divider">
                <span className="ev-rsvp-divider-line" />
                <span className="ev-rsvp-divider-diamond" />
                <span className="ev-rsvp-divider-line" />
              </div>

              <div className="ev-rsvp-card">
                {rsvpView === 'summary' && savedResponse ? (
                  <div className="ev-rsvp-summary">
                    <span className="ev-rsvp-status-badge">
                      {justSubmitted ? 'Response Sent' : 'Already Answered'}
                    </span>

                    <h3 className="ev-rsvp-success-title">
                      {justSubmitted
                        ? 'Thank you, your response has been sent'
                        : 'Thank you, we have your response'}
                    </h3>

                    <div className="ev-rsvp-summary-details">
                      <div className="ev-rsvp-summary-row">
                        <span className="ev-rsvp-summary-key">Guest</span>
                        <span className="ev-rsvp-summary-val">{savedResponse.guestName}</span>
                      </div>

                      <div className="ev-rsvp-summary-row">
                        <span className="ev-rsvp-summary-key">Attendance</span>
                        <span className="ev-rsvp-summary-val">
                          {savedResponse.attending ? 'Joyfully accepts' : 'Regretfully declines'}
                        </span>
                      </div>

                      <div className="ev-rsvp-summary-row">
                        <span className="ev-rsvp-summary-key">Invited Guests</span>
                        <span className="ev-rsvp-summary-val">
                          {savedResponse.party?.mode === 'count' && savedResponse.party.count
                            ? `${savedResponse.party.count} ${
                                savedResponse.party.count === 1 ? 'guest' : 'guests'
                              }`
                            : savedResponse.party?.mode === 'family'
                              ? 'With family'
                              : 'Not specified'}
                        </span>
                      </div>

                      {savedResponse.message && (
                        <div className="ev-rsvp-summary-msg">“{savedResponse.message}”</div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="ev-rsvp-edit-btn"
                      onClick={() => {
                        setGuestStateFromSaved(savedResponse);
                        setRsvpError(null);
                        setRsvpView('form');
                      }}
                    >
                      Edit my response
                    </button>
                  </div>
                ) : (
                  <form className="ev-rsvp-form" onSubmit={handleRsvpSubmit} noValidate>
                    <div className="ev-rsvp-field">
                      <span className="ev-rsvp-label">Will you attend?</span>
                      <div className="ev-rsvp-choice-grid" role="group" aria-label="Attendance">
                        <button
                          type="button"
                          className={`ev-rsvp-choice${rsvpAttending === true ? ' is-selected' : ''}`}
                          aria-pressed={rsvpAttending === true}
                          onClick={() => setRsvpAttending(true)}
                          disabled={rsvpSending}
                        >
                          Joyfully accepts
                        </button>
                        <button
                          type="button"
                          className={`ev-rsvp-choice${rsvpAttending === false ? ' is-selected' : ''}`}
                          aria-pressed={rsvpAttending === false}
                          onClick={() => setRsvpAttending(false)}
                          disabled={rsvpSending}
                        >
                          Regretfully declines
                        </button>
                      </div>
                    </div>

                    <div className="ev-rsvp-field">
                      <label htmlFor="ev-rsvp-name" className="ev-rsvp-label">
                        Guest name
                      </label>
                      <input
                        id="ev-rsvp-name"
                        type="text"
                        maxLength={80}
                        required
                        value={rsvpGuestName}
                        onChange={(e) => setRsvpGuestName(e.target.value)}
                        onFocus={handleFieldFocus}
                        placeholder="Your full name"
                        disabled={rsvpSending}
                        className="ev-rsvp-input"
                      />
                    </div>

                    <div className="ev-rsvp-field">
                      <span className="ev-rsvp-label">Invited guests (optional)</span>
                      <div className="ev-rsvp-party-row">
                        <button
                          type="button"
                          className={`ev-rsvp-party-btn${rsvpPartyMode === 'count' ? ' is-selected' : ''}`}
                          aria-pressed={rsvpPartyMode === 'count'}
                          onClick={() =>
                            setRsvpPartyMode((prev) => (prev === 'count' ? 'none' : 'count'))
                          }
                          disabled={rsvpSending}
                        >
                          Number of guests
                        </button>
                        <button
                          type="button"
                          className={`ev-rsvp-party-btn${rsvpPartyMode === 'family' ? ' is-selected' : ''}`}
                          aria-pressed={rsvpPartyMode === 'family'}
                          onClick={() =>
                            setRsvpPartyMode((prev) => (prev === 'family' ? 'none' : 'family'))
                          }
                          disabled={rsvpSending}
                        >
                          With family
                        </button>
                      </div>

                      {rsvpPartyMode === 'count' && (
                        <div className="ev-rsvp-count-wrap">
                          <input
                            type="number"
                            min={1}
                            max={20}
                            step={1}
                            value={rsvpPartyCount}
                            onChange={(e) => setRsvpPartyCount(e.target.value)}
                            onFocus={handleFieldFocus}
                            aria-label="Number of guests"
                            disabled={rsvpSending}
                            className="ev-rsvp-input ev-rsvp-count-input"
                          />
                          <span className="ev-rsvp-count-hint">1 to 20 guests</span>
                        </div>
                      )}
                    </div>

                    <div className="ev-rsvp-field">
                      <div className="ev-rsvp-label-row">
                        <label htmlFor="ev-rsvp-msg" className="ev-rsvp-label">
                          Message to the couple (optional)
                        </label>
                        <span className="ev-rsvp-counter">{rsvpMessage.length}/300</span>
                      </div>
                      <textarea
                        id="ev-rsvp-msg"
                        maxLength={300}
                        value={rsvpMessage}
                        onChange={(e) => setRsvpMessage(e.target.value)}
                        onFocus={handleFieldFocus}
                        placeholder="Share your blessings or a short note..."
                        disabled={rsvpSending}
                        className="ev-rsvp-textarea"
                      />
                    </div>

                    {rsvpError && (
                      <div className="ev-rsvp-error" role="alert">
                        {rsvpError}
                      </div>
                    )}

                    <button type="submit" disabled={rsvpSending} className="ev-rsvp-submit">
                      {rsvpSending ? 'Sending...' : 'Send RSVP'}
                    </button>
                  </form>
                )}
              </div>

              {rsvp.isDemo && (
                <p className="ev-rsvp-demo-note">Demo only, responses are not saved</p>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Top Event Switcher Navbar (appears on scroll past Hero) */}
      {sortedEvents.length > 0 && (
        <nav className="event-navbar" aria-label="Wedding Events" ref={navRef}>
          <div className="event-navbar-inner">
            {sortedEvents.map((evt, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={evt.id || idx}
                  type="button"
                  className={`event-nav-btn${isActive ? ' is-active' : ''}`}
                  aria-pressed={isActive}
                  onClick={() => setSelectedEventIndex(idx)}
                >
                  {getNavEventLabel(evt)}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <button className="scroll-btn" id="scrollBtn" type="button" aria-label="Scroll down" ref={btnRef}>
        <span className="scroll-btn-text">Scroll Down</span>
        <span className="scroll-btn-arrow" aria-hidden="true">
          ↓
        </span>
      </button>
    </main>
  );

  return <div ref={hostRef}>{portalContainer ? createPortal(markup, portalContainer) : null}</div>;
};
