import React, { useEffect, useRef, useState, useMemo } from 'react';
import { TemplateComponentProps } from '../types';
import { getMainEventInfo } from '../_shared/mainEventUtils';
import { ASSETS, SHOW_ATTIRE } from './assets';
import { STRINGS } from './strings';
import './emerald.css';

const FONT_LINK_ID = 'er-fonts';
const FONT_URL =
  'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Cinzel:wght@400;600&family=Great+Vibes&family=Montserrat:wght@300;400;500&family=Playfair+Display:ital,wght@0,400;1,400&family=Noto+Naskh+Arabic:wght@400;600&family=Noto+Nastaliq+Urdu:wght@400;700&display=swap';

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
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric' }).format(d),
    10
  );
  const suffix = getOrdinalSuffix(dayNum);
  const month = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', month: 'long' })
    .format(d)
    .toUpperCase();
  const year = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Karachi', year: 'numeric' }).format(d);
  return `${dayNum}${suffix} ${month} ${year}`;
}

function formatFooterDateUr(d: Date): string {
  const dayNum = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric' }).format(d);
  const month = new Intl.DateTimeFormat('ur-PK', { timeZone: 'Asia/Karachi', month: 'long' }).format(d);
  const year = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', year: 'numeric' }).format(d);
  return `${dayNum} ${month} ${year}`;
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

export const EmeraldRoyaleTemplate: React.FC<TemplateComponentProps> = ({ data, language, guestName }) => {
  const langKey = language === 'ur' ? 'ur' : 'en';
  const isUrdu = langKey === 'ur';
  const t = STRINGS[langKey];

  const mainEvent = useMemo(() => getMainEventInfo(data), [data]);

  const [hasStarted, setHasStarted] = useState(false);
  const [isLocked, setIsLocked] = useState(true);
  const [showButton, setShowButton] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [animateBreath, setAnimateBreath] = useState(false);

  const [countdown, setCountdown] = useState({
    days: '00',
    hours: '00',
    minutes: '00',
    seconds: '00',
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const heroContainerRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Fonts loading
  useEffect(() => {
    if (!document.getElementById(FONT_LINK_ID)) {
      const link = document.createElement('link');
      link.id = FONT_LINK_ID;
      link.rel = 'stylesheet';
      link.href = FONT_URL;
      document.head.appendChild(link);
    }
  }, []);

  // Names formatting
  const groomName = isUrdu && data.coupleNames.groomUr ? data.coupleNames.groomUr : data.coupleNames.groom;
  const brideName = isUrdu && data.coupleNames.brideUr ? data.coupleNames.brideUr : data.coupleNames.bride;

  const groomParents = isUrdu
    ? data.parentsNames?.groomParentsUr || data.parentsNames?.groomParents
    : data.parentsNames?.groomParents;
  const brideParents = isUrdu
    ? data.parentsNames?.brideParentsUr || data.parentsNames?.brideParents
    : data.parentsNames?.brideParents;

  // Countdown timer interval
  useEffect(() => {
    const pad = (n: number) => String(Math.max(0, n)).padStart(2, '0');
    const target = mainEvent.targetTimestamp;

    const tick = () => {
      const now = Date.now();
      const totalSeconds = Math.max(0, Math.floor((target - now) / 1000));
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      setCountdown({
        days: pad(days),
        hours: pad(hours),
        minutes: pad(minutes),
        seconds: pad(seconds),
      });
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [mainEvent.targetTimestamp]);

  // Sparkles canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const heroContainer = heroContainerRef.current;
    if (!canvas || !heroContainer) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let running = false;
    let heroVisible = true;
    let rafId = 0;

    const goldColors = ['#FFE57F', '#FFD700', '#FFC107', '#FFF8E1', '#D4AF37'];

    class Sparkle {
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
        const zone = Math.random() < 0.5 ? 'topRight' : 'bottomLeft';
        if (zone === 'topRight') {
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

    const particles: Sparkle[] = [];

    const resizeCanvas = () => {
      canvas.width = heroContainer.clientWidth;
      canvas.height = heroContainer.clientHeight;
      particles.forEach((p) => p.reset());
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const loop = () => {
      if (!running || !heroVisible) {
        rafId = 0;
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        p.update();
        p.draw();
      });
      rafId = requestAnimationFrame(loop);
    };

    const kick = () => {
      if (running && heroVisible && !rafId) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const particleCount = reduceMotion ? 25 : 70;
    for (let i = 0; i < particleCount; i++) {
      particles.push(new Sparkle());
    }
    running = true;
    kick();

    // Observe hero visibility to stop loop when scrolled out
    const heroObserver = new IntersectionObserver(
      (entries) => {
        heroVisible = entries[0].isIntersecting;
        kick();
      },
      { root: scrollerRef.current, threshold: 0.05 }
    );
    heroObserver.observe(heroContainer);

    return () => {
      running = false;
      window.removeEventListener('resize', resizeCanvas);
      if (rafId) cancelAnimationFrame(rafId);
      heroObserver.disconnect();
    };
  }, []);

  // IntersectionObserver for scroll reveal
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const CONTENT_SELECTOR =
      '.rise-content, .date-content-wrapper, .countdown-content-wrapper, .celebration-content-wrapper, ' +
      '.schedule-content-wrapper, .venue-content-wrapper, .attire-content-wrapper, .final-content-wrapper';

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const content = entry.target.querySelector(CONTENT_SELECTOR);
          if (content) {
            content.classList.add('in-view');
          }
          observer.unobserve(entry.target);
        });
      },
      { root: scroller, threshold: 0.2 }
    );

    const sections = Array.from(scroller.children);
    sections.forEach((s) => observer.observe(s));

    return () => observer.disconnect();
  }, []);

  // Handle hero tap / start video
  const handleHeroClick = () => {
    if (hasStarted) return;
    setHasStarted(true);

    const sparkleDelay = (23 / 30) * 1000;
    const buttonDelay = 2000;

    if (videoRef.current) {
      const p = videoRef.current.play();
      if (p && typeof p.then === 'function') {
        p.catch(() => {
          // Play failed or fallback
        });
      }
    }

    setTimeout(() => {
      setAnimateBreath(true);
    }, sparkleDelay);

    setTimeout(() => {
      setIsLocked(false);
      setShowButton(true);
    }, buttonDelay);
  };

  // Scroll button click & scroll position observer
  const handleScrollClick = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const sections = Array.from(scroller.children) as HTMLElement[];
    const currentY = scroller.scrollTop;
    const next = sections.find((s) => s.offsetTop > currentY + 5);

    if (next) {
      scroller.scrollTo({ top: next.offsetTop, behavior: 'smooth' });
    }
  };

  const handleScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const isAtEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 40;
    setAtEnd(isAtEnd);
  };

  // Schedule timeline logic
  const eventsList = useMemo(() => {
    if (!data.events || data.events.length === 0) return [];
    return [...data.events].sort((a, b) => {
      const timeA = a.startsAt ? new Date(a.startsAt).getTime() : 0;
      const timeB = b.startsAt ? new Date(b.startsAt).getTime() : 0;
      return timeA - timeB;
    });
  }, [data.events]);

  const allSameDate = useMemo(() => {
    if (eventsList.length <= 1) return true;
    const firstDate = eventsList[0].date;
    return eventsList.every((e) => e.date === firstDate);
  }, [eventsList]);

  // Venue section logic
  const uniqueVenues = useMemo(() => {
    if (!eventsList || eventsList.length === 0) return [];
    const map = new Map<string, { venueName: string; venueAddress?: string; mapsUrl?: string; eventName: string; venueImageUrl?: string | null }>();

    eventsList.forEach((e) => {
      const key = `${e.venueName}_${e.venueAddress || ''}`;
      if (!map.has(key)) {
        map.set(key, {
          venueName: isUrdu && e.venueNameUr ? e.venueNameUr : e.venueName,
          venueAddress: isUrdu && e.venueAddressUr ? e.venueAddressUr : e.venueAddress,
          mapsUrl: e.googleMapsUrl,
          eventName: isUrdu && e.nameUr ? e.nameUr : e.name,
          venueImageUrl: e.venueImageUrl,
        });
      }
    });

    return Array.from(map.values());
  }, [eventsList, isUrdu]);

  const isSingleVenue = uniqueVenues.length <= 1;

  // Footer date
  const finalFooterDateStr = isUrdu ? formatFooterDateUr(mainEvent.date) : formatFooterDateEn(mainEvent.date);

  return (
    <div className={`er-invite ${isUrdu ? 'lang-ur' : 'lang-en'}`}>
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className={`app-viewport ${isLocked ? 'is-locked' : ''}`}
      >
        {/* SECTION 1: HERO SECTION */}
        <div ref={heroContainerRef} onClick={handleHeroClick} className="hero-section" id="mainContainer">
          <video ref={videoRef} id="bgVideo" className="bg-video" playsInline muted>
            <source src={ASSETS.video} type="video/mp4" />
          </video>

          <canvas ref={canvasRef} id="sparkleCanvas" />

          {!hasStarted && (
            <div className="click-hint" id="hint">
              {t.tapToOpen}
            </div>
          )}

          <div className={`text-overlay ${animateBreath ? 'animate-breath' : ''}`} id="textOverlay">
            <div className="header-tag">{t.weddingInvitation}</div>

            {guestName && <div className="guest-greeting-tag">{guestName}</div>}

            <div className="save-the-date">
              <span className="line1">{t.save}</span>
              <span className="line2">{t.date}</span>
            </div>

            <div className="couples-names">
              <span className="name">{groomName}</span>
              <span className="and">{t.and}</span>
              <span className="name">{brideName}</span>
            </div>

            {(groomParents || brideParents) && (
              <div className="parents-names">
                {groomParents && (
                  <div className="son-of">
                    {t.sonOf} {groomParents}
                  </div>
                )}
                {brideParents && (
                  <div className="daughter-of">
                    {t.daughterOf} {brideParents}
                  </div>
                )}
              </div>
            )}

            <div className="date-quote-container">
              <div className="date-box">
                <div className="day-name">{mainEvent.weekdayEn}</div>
                <div className="day-num">{mainEvent.day}</div>
                <div className="month-name">{mainEvent.monthEn.replace(/ /g, '')}</div>
              </div>
              <div className="quote-box">{t.heroQuote}</div>
            </div>

            <div className="footer-details" />
          </div>
        </div>

        {/* SECTION 2: BLESSING SECTION */}
        <div className="blessing-section" id="blessingSection">
          <div className="circle-frame" />

          <div className="rise-content" id="riseContent">
            <div className="bismillah-tag">{t.bismillahTag}</div>
            <div className="arabic-calligraphy">{t.bismillahArabic}</div>

            <div className="divider-line">
              <div className="diamond" />
            </div>

            <div className="main-heading">
              {t.blessingHeadingStart} <span>{t.blessingHeadingEnd}</span>
            </div>

            <p className="sub-text">{t.blessingSubtext}</p>
          </div>

          <img src={ASSETS.flower} alt="Floral Decoration" className="flower-watermark" />
        </div>

        {/* SECTION 3: SAVE THE DATE */}
        <section className="date-section" id="dateSection">
          <div className="date-content-wrapper" id="dateContent">
            <img src={ASSETS.flower} alt="Floral Decoration" className="flower-top-right" />

            <div className="double-border-box">
              <div className="save-tag">{t.saveTheDateTag}</div>

              <div className="date-divider-line">
                <span className="calendar-icon">📅</span>
              </div>

              <div className="large-date-num">{mainEvent.day}</div>
              <div className="month-title">{mainEvent.monthEn.replace(/ /g, '')}</div>
              <div className="year-title">{mainEvent.year}</div>

              <div className="small-divider" />

              <div className="day-time-info">
                {isUrdu ? mainEvent.dateTimeLineUr : mainEvent.dateTimeLineEn}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: COUNTDOWN */}
        <section className="countdown-section" id="countdownSection">
          <div className="countdown-content-wrapper" id="countdownContent">
            <img src={ASSETS.ribbon} alt="Ribbon Decoration" className="ribbon-watermark" />

            <div className="countdown-top-tag">{t.untilForever}</div>

            <div className="countdown-main-heading">
              {t.countdownHeadingStart} <span>{t.countdownHeadingEnd}</span>
            </div>

            <div className="timer-grid">
              <div className="timer-box">
                <div className="timer-line-top" />
                <div className="timer-num">{countdown.days}</div>
                <div className="timer-label">{t.days}</div>
                <div className="timer-line-bottom" />
              </div>

              <div className="timer-box">
                <div className="timer-line-top" />
                <div className="timer-num">{countdown.hours}</div>
                <div className="timer-label">{t.hours}</div>
                <div className="timer-line-bottom" />
              </div>

              <div className="timer-box">
                <div className="timer-line-top" />
                <div className="timer-num">{countdown.minutes}</div>
                <div className="timer-label">{t.minutes}</div>
                <div className="timer-line-bottom" />
              </div>

              <div className="timer-box">
                <div className="timer-line-top" />
                <div className="timer-num">{countdown.seconds}</div>
                <div className="timer-label">{t.seconds}</div>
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

            <div className="celebration-tag">{t.celebrationTag}</div>

            <h2 className="celebration-heading">
              {t.celebrationHeadingStart} <span>{t.celebrationHeadingEnd}</span>
            </h2>

            <img src={ASSETS.bloons} alt="Decoration" className="bloons-right-accent" />

            <p className="celebration-subtext">{t.celebrationSubtext}</p>

            <div className="celebration-icons-row">
              <div className="icon-item">
                <span className="icon-symbol">♡</span>
                <span className="icon-text">{t.love}</span>
              </div>
              <div className="icon-item">
                <span className="icon-symbol">✦</span>
                <span className="icon-text">{t.joy}</span>
              </div>
              <div className="icon-item">
                <span className="icon-symbol">∞</span>
                <span className="icon-text">{t.forever}</span>
              </div>
            </div>

            <img src={ASSETS.flower} alt="Flowers" className="celebration-flower-left" />
          </div>
        </section>

        {/* SECTION 6: SCHEDULE */}
        <section className="schedule-section" id="scheduleSection">
          <div className="schedule-content-wrapper" id="scheduleContent">
            <div className="schedule-top-tag">
              {allSameDate
                ? `${t.ceremonyDayPrefix} ${isUrdu ? mainEvent.weekdayUr : mainEvent.weekdayEn}`
                : t.ourCelebrations}
            </div>

            <h2 className="schedule-main-heading">
              {t.scheduleHeadingStart} <span>{t.scheduleHeadingEnd}</span>
            </h2>

            <div className="timeline-container">
              <div className="timeline-line" />

              {eventsList.map((evt) => {
                const eventName = isUrdu && evt.nameUr ? evt.nameUr : evt.name;
                const eventTime = isUrdu && evt.timeUr ? evt.timeUr : evt.time;
                const eventDate = isUrdu && evt.dateUr ? evt.dateUr : evt.date;
                const venueName = isUrdu && evt.venueNameUr ? evt.venueNameUr : evt.venueName;

                return (
                  <div key={evt.id} className="timeline-item">
                    <div className="timeline-dot" />
                    <div className="timeline-content">
                      <div className="timeline-time">{eventTime}</div>
                      <div className="timeline-title">{eventName}</div>
                      <div className="timeline-desc">
                        {!allSameDate ? `${eventDate} · ${venueName}` : venueName}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <img src={ASSETS.ribbon} alt="Ribbon Decoration" className="schedule-ribbon-right" />
          </div>
        </section>

        {/* SECTION 7: OUR VENUE */}
        <section className="venue-section" id="venueSection">
          <div className="venue-content-wrapper" id="venueContent">
            <img src={ASSETS.flower} alt="Floral Decoration" className="venue-flower-top-right" />
            <img src={ASSETS.bloons} alt="Balloons Decoration" className="venue-bloons-left" />

            <h2 className="venue-main-heading">
              {t.ourVenue} <span>{t.venue}</span>
            </h2>

            <img src={uniqueVenues[0]?.venueImageUrl || ASSETS.venueIllustration} alt="Venue Illustration" className="venue-illustration" />

            {isSingleVenue ? (
              <div className="venue-block">
                <div className="venue-name">{uniqueVenues[0]?.venueName || 'Venue'}</div>
                {uniqueVenues[0]?.venueAddress && (
                  <div className="venue-address">{uniqueVenues[0].venueAddress}</div>
                )}
                <a
                  href={uniqueVenues[0]?.mapsUrl || 'https://maps.google.com'}
                  target="_blank"
                  rel="noreferrer"
                  className="view-location-link"
                >
                  <span className="location-icon">📍</span> {t.viewLocation}
                </a>
              </div>
            ) : (
              uniqueVenues.map((v, idx) => (
                <div key={idx} className="venue-block">
                  <div className="venue-event-label">{v.eventName}</div>
                  <div className="venue-name">{v.venueName}</div>
                  {v.venueAddress && <div className="venue-address">{v.venueAddress}</div>}
                  <a
                    href={v.mapsUrl || 'https://maps.google.com'}
                    target="_blank"
                    rel="noreferrer"
                    className="view-location-link"
                  >
                    <span className="location-icon">📍</span> {t.viewLocation}
                  </a>
                </div>
              ))
            )}
          </div>
        </section>

        {/* SECTION 8: FORMAL ATTIRE (Hidden when SHOW_ATTIRE === false) */}
        {SHOW_ATTIRE && (
          <section className="attire-section" id="attireSection">
            <div className="attire-content-wrapper" id="attireContent">
              <div className="attire-top-tag">{t.dressBeautifully}</div>

              <h2 className="attire-main-heading">
                {t.formalAttireStart} <span>{t.formalAttireEnd}</span>
              </h2>

              <div className="attire-border-box">
                <div className="attire-icon-circle">
                  <span className="sparkle-symbol">✨</span>
                </div>

                <div className="dress-code-title">{t.elegantFormal}</div>

                <p className="dress-code-desc">{t.formalDesc}</p>

                <div className="attire-specs">
                  <div className="spec-row">
                    <strong>{t.men}</strong> {t.suits}
                  </div>
                  <div className="spec-row">
                    <strong>{t.women}</strong> {t.sarees}
                  </div>
                </div>
              </div>

              <img src={ASSETS.flower} alt="Floral Decoration" className="attire-flower-left" />
              <img src={ASSETS.ribbon} alt="Ribbon Decoration" className="attire-ribbon-right" />
            </div>
          </section>
        )}

        {/* SECTION 9: FINAL BLESSING */}
        <section className="final-section" id="finalSection">
          <div className="final-content-wrapper" id="finalContent">
            <div className="final-top-tag">{t.weWouldLove}</div>

            <div className="final-divider">
              <span className="line-side" />
              <span className="heart-symbol">♥</span>
              <span className="line-side" />
            </div>

            <p className="final-blessing-text">
              {isUrdu && data.customMessageUr
                ? data.customMessageUr
                : data.customMessage || t.finalBlessing}
            </p>

            <div className="final-arabic-dua">
              <span className="dua-icon-left">🤍</span>
              {t.finalDuaArabic}
              <span className="dua-icon-right">🤍</span>
            </div>

            <div className="final-dua-translation">{t.finalDuaTranslation}</div>

            <div className="final-footer-info">
              {groomName.toUpperCase()} & {brideName.toUpperCase()} ·{' '}
              {isUrdu ? mainEvent.weekdayUr : mainEvent.weekdayEn} · {finalFooterDateStr}
            </div>

            <img src={ASSETS.flower} alt="Floral Decoration" className="final-flower-left" />
            <img src={ASSETS.bloons} alt="Balloons" className="final-bloons-top-left" />
            <img src={ASSETS.bloons} alt="Balloons" className="final-bloons-bottom-right" />
          </div>
        </section>

        {/* Scroll button fixed at bottom of viewport */}
        <button
          className={`scroll-btn ${showButton ? 'show' : ''} ${atEnd ? 'at-end' : ''}`}
          type="button"
          onClick={handleScrollClick}
          aria-label={t.scrollDown}
        >
          <span className="scroll-btn-text">{t.scrollDown}</span>
          <span className="scroll-btn-arrow" aria-hidden="true">
            ↓
          </span>
        </button>
      </div>
    </div>
  );
};
