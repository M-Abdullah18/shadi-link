import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Users,
  Send,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  MessageCircle,
  UserPlus,
  RefreshCw,
  Trash2,
  Loader2,
  AlertCircle,
  Calendar,
  HeartHandshake,
  Share2,
  Phone,
  Clock,
  Music,
  Upload,
} from 'lucide-react';
import {
  addHostGuest,
  deleteHostGuest,
  deleteHostMusic,
  fetchHostPanel,
  HostPanelData,
  HostPanelFetchResult,
  markGuestSent,
  regenerateGuestLink,
  uploadHostMusic,
} from '../api/host';

const HOST_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
const POLL_INTERVAL_MS = 60 * 1000;

function normalizePakistanPhoneClient(
  raw: string
): { ok: true; value: string | undefined } | { ok: false; messageEn: string; messageUr: string } {
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().replace(/[\s-]+/g, '').replace(/^\+/, '');
  if (!cleaned) {
    return { ok: true, value: undefined };
  }

  let normalized = cleaned;
  if (/^03\d{9}$/.test(cleaned)) {
    normalized = `92${cleaned.slice(1)}`;
  } else if (/^3\d{9}$/.test(cleaned)) {
    normalized = `92${cleaned}`;
  }

  if (!/^923\d{9}$/.test(normalized)) {
    return {
      ok: false,
      messageEn: 'Please enter a valid Pakistan mobile number (like 0300 1234567) or leave it blank.',
      messageUr: 'براہ کرم درست پاکستانی موبائل نمبر درج کریں (مثلاً 0300 1234567) یا خالی چھوڑ دیں۔',
    };
  }

  return { ok: true, value: normalized };
}

function openExternalUrl(url: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function formatPakistanDateTime(isoDate: string, isUr: boolean): string {
  try {
    return new Intl.DateTimeFormat(isUr ? 'ur-PK' : 'en-PK', {
      timeZone: 'Asia/Karachi',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(isoDate));
  } catch {
    return '';
  }
}

function buildGuestWhatsAppUrl(
  coupleTitle: string,
  guestName: string,
  guestUrl: string,
  isUr: boolean,
  normalizedPhone?: string
): string {
  const text = isUr
    ? `السلام علیکم ${guestName}!\nآپ کو ${coupleTitle} کی شادی کی تقریب میں شرکت کی پرخلوص دعوت دی جاتی ہے۔\n\nاپنا ذاتی دعوت نامہ دیکھنے اور شرکت کی اطلاع دینے کے لیے نیچے دیے گئے لنک پر کلک کریں:\n${guestUrl}`
    : `Salam ${guestName}!\nYou are cordially invited to the wedding celebration of ${coupleTitle}.\n\nView your personal invitation and share your RSVP here:\n${guestUrl}`;

  if (normalizedPhone) {
    return `https://wa.me/${encodeURIComponent(normalizedPhone)}?text=${encodeURIComponent(text)}`;
  }
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function buildCommonWhatsAppUrl(coupleTitle: string, commonUrl: string, isUr: boolean): string {
  const text = isUr
    ? `السلام علیکم!\nآپ کو ${coupleTitle} کی شادی کی تقریب میں شرکت کی پرخلوص دعوت دی جاتی ہے۔\n\nدعوت نامہ دیکھنے اور شرکت کی اطلاع دینے کے لیے نیچے دیے گئے لنک پر کلک کریں:\n${commonUrl}`
    : `Salam!\nYou are cordially invited to the wedding celebration of ${coupleTitle}.\n\nView the invitation card and share your RSVP here:\n${commonUrl}`;

  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export const HostPanelPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();

  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<HostPanelFetchResult | null>(null);

  // Add guest form state (kept intact when errors occur)
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingMode, setSubmittingMode] = useState<'whatsapp' | 'add' | null>(null);

  // Per-guest action states
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyGuestId, setBusyGuestId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionFeedbackError, setActionFeedbackError] = useState<string | null>(null);

  // Music card states
  const [musicUploading, setMusicUploading] = useState(false);
  const [musicDeleting, setMusicDeleting] = useState(false);
  const [confirmDeleteMusic, setConfirmDeleteMusic] = useState(false);
  const [musicNotice, setMusicNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);

  // Remember normalized phones added during this session so "Send on WhatsApp" can pre-target them
  const sessionPhonesRef = useRef<Map<string, string>>(new Map());
  const lastFetchedAtRef = useRef<number>(0);

  const loadPanel = useCallback(
    async (silent = false) => {
      if (!token) {
        setResult({ kind: 'invalid', message: 'This couple link is not valid.' });
        setLoading(false);
        return;
      }

      if (!silent) {
        setLoading(true);
      }

      const res = await fetchHostPanel(token);
      setResult(res);
      lastFetchedAtRef.current = Date.now();
      setLoading(false);
    },
    [token]
  );

  // Initial load
  useEffect(() => {
    loadPanel(false);
  }, [loadPanel]);

  // Auto-refresh every 60s while tab is visible
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadPanel(true);
      }
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastFetchedAtRef.current >= POLL_INTERVAL_MS) {
        loadPanel(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadPanel]);

  // Privacy meta tags & safe title/dir/lang while mounted (NEVER include token in title or console)
  const loadedData: HostPanelData | null = result?.kind === 'ok' ? result.data : null;
  const isUr = loadedData?.language === 'ur';

  useEffect(() => {
    const originalTitle = document.title;
    const originalDir = document.documentElement.dir;
    const originalLang = document.documentElement.lang;

    const ensureMeta = (name: string, content: string) => {
      const existing = document.querySelector(`meta[name="${name}"]`);
      if (existing) {
        const prev = existing.getAttribute('content');
        existing.setAttribute('content', content);
        return () => {
          if (prev === null) existing.removeAttribute('content');
          else existing.setAttribute('content', prev);
        };
      }
      const meta = document.createElement('meta');
      meta.setAttribute('name', name);
      meta.setAttribute('content', content);
      document.head.appendChild(meta);
      return () => {
        if (meta.parentNode) meta.parentNode.removeChild(meta);
      };
    };

    const cleanupRobots = ensureMeta('robots', 'noindex');
    const cleanupReferrer = ensureMeta('referrer', 'no-referrer');

    if (loadedData) {
      document.title = loadedData.coupleTitle
        ? `${loadedData.coupleTitle} — ${isUr ? 'جوڑے کا پینل' : 'Couple Panel'}`
        : 'ShaadiLink';
      document.documentElement.dir = isUr ? 'rtl' : 'ltr';
      document.documentElement.lang = isUr ? 'ur' : 'en';
    } else {
      document.title = 'ShaadiLink';
    }

    return () => {
      document.title = originalTitle;
      document.documentElement.dir = originalDir;
      document.documentElement.lang = originalLang;
      cleanupRobots();
      cleanupReferrer();
    };
  }, [loadedData, isUr]);

  const handleCopyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    });
  };

  const handleAddGuest = async (sendOnWhatsApp: boolean) => {
    if (!token || !loadedData) return;
    setFormError(null);
    setActionFeedbackError(null);

    const trimmedName = guestName.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!trimmedName) {
      setFormError(isUr ? 'براہ کرم مہمان کا نام درج کریں۔' : 'Please enter the guest name.');
      return;
    }
    if (trimmedName.length > 80) {
      setFormError(isUr ? 'نام 80 حروف سے زیادہ نہیں ہو سکتا۔' : 'Guest name cannot exceed 80 characters.');
      return;
    }

    const phoneValidation = normalizePakistanPhoneClient(guestPhone);
    if (!phoneValidation.ok) {
      setFormError(isUr ? phoneValidation.messageUr : phoneValidation.messageEn);
      return;
    }

    setSubmittingMode(sendOnWhatsApp ? 'whatsapp' : 'add');
    try {
      const created = await addHostGuest(token, {
        name: trimmedName,
        ...(phoneValidation.value ? { phone: phoneValidation.value } : {}),
      });

      if (phoneValidation.value) {
        sessionPhonesRef.current.set(created.id, phoneValidation.value);
      }

      if (sendOnWhatsApp) {
        const waUrl = buildGuestWhatsAppUrl(
          loadedData.coupleTitle,
          created.name,
          created.url,
          isUr,
          phoneValidation.value
        );
        openExternalUrl(waUrl);

        try {
          await markGuestSent(token, created.id);
        } catch {
          // Even if marking sent fails momentarily, reload will reflect latest server state
        }
      }

      setGuestName('');
      setGuestPhone('');
      await loadPanel(true);
    } catch (err: any) {
      setFormError(
        err?.message ||
          (isUr ? 'مہمان شامل نہیں ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔' : 'Could not add guest. Please try again.')
      );
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleMarkExistingGuestSent = async (guestId: string) => {
    if (!token) return;
    setActionFeedbackError(null);
    setBusyGuestId(guestId);
    try {
      await markGuestSent(token, guestId);
      await loadPanel(true);
    } catch (err: any) {
      setActionFeedbackError(
        err?.message || (isUr ? 'اسٹیٹس اپڈیٹ نہیں ہو سکا۔' : 'Could not update status.')
      );
    } finally {
      setBusyGuestId(null);
    }
  };

  const handleRegenerateGuest = async (guestId: string) => {
    if (!token) return;
    setActionFeedbackError(null);
    setBusyGuestId(guestId);
    try {
      await regenerateGuestLink(token, guestId);
      await loadPanel(true);
    } catch (err: any) {
      setActionFeedbackError(
        err?.message || (isUr ? 'نیا لنک نہیں بن سکا۔' : 'Could not create a new link.')
      );
    } finally {
      setBusyGuestId(null);
    }
  };

  const handleDeleteGuest = async (guestId: string) => {
    if (!token) return;
    setActionFeedbackError(null);
    setBusyGuestId(guestId);
    try {
      await deleteHostGuest(token, guestId);
      sessionPhonesRef.current.delete(guestId);
      setConfirmDeleteId(null);
      await loadPanel(true);
    } catch (err: any) {
      setActionFeedbackError(
        err?.message || (isUr ? 'مہمان کو حذف نہیں کیا جا سکا۔' : 'Could not delete guest.')
      );
    } finally {
      setBusyGuestId(null);
    }
  };

  const handleMusicFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token || musicUploading || musicDeleting) return;

    setMusicNotice(null);
    setConfirmDeleteMusic(false);

    const hasMp3Ext = /\.mp3$/i.test(file.name);
    const hasAllowedType =
      !file.type || file.type === 'audio/mpeg' || file.type === 'audio/mp3';

    if (!hasMp3Ext || !hasAllowedType) {
      setMusicNotice({
        kind: 'error',
        text: isUr ? 'براہ کرم ایک MP3 فائل چنیں۔' : 'Please choose an MP3 file.',
      });
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      setMusicNotice({
        kind: 'error',
        text: isUr
          ? 'یہ فائل بہت بڑی ہے۔ براہ کرم 4 MB سے کم کی MP3 چنیں (128 kbps پر تقریباً 4 منٹ)۔'
          : 'This file is too large. Please choose an MP3 under 4 MB (about 4 minutes at 128 kbps).',
      });
      return;
    }

    if (file.size < 1024) {
      setMusicNotice({
        kind: 'error',
        text: isUr ? 'براہ کرم ایک درست MP3 فائل چنیں۔' : 'Please choose an MP3 file.',
      });
      return;
    }

    setMusicUploading(true);
    try {
      await uploadHostMusic(token, file);
      setMusicNotice({
        kind: 'success',
        text: isUr ? 'پس منظر کی موسیقی محفوظ ہو گئی۔' : 'Background music saved.',
      });
      await loadPanel(true);
    } catch (err: any) {
      setMusicNotice({
        kind: 'error',
        text:
          err?.message ||
          (isUr
            ? 'MP3 اپ لوڈ نہیں ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
            : 'Could not upload the MP3 file. Please try again.'),
      });
    } finally {
      setMusicUploading(false);
    }
  };

  const handleRemoveMusic = async () => {
    if (!token || musicUploading || musicDeleting) return;
    setMusicNotice(null);
    setMusicDeleting(true);
    try {
      await deleteHostMusic(token);
      setConfirmDeleteMusic(false);
      setMusicNotice({
        kind: 'success',
        text: isUr ? 'موسیقی ہٹا دی گئی۔' : 'Music removed.',
      });
      await loadPanel(true);
    } catch (err: any) {
      setMusicNotice({
        kind: 'error',
        text:
          err?.message ||
          (isUr ? 'موسیقی ہٹائی نہیں جا سکی۔' : 'Could not remove the music.'),
      });
    } finally {
      setMusicDeleting(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-canvas text-content p-6">
        <div className="flex flex-col items-center text-center gap-4 max-w-sm">
          <div className="w-14 h-14 rounded-full bg-primary-subtle border border-accent/40 flex items-center justify-center text-primary shadow-card">
            <Loader2 className="w-7 h-7 animate-spin text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-serif font-bold text-primary mb-1">
              Loading Couple Panel...
            </h2>
            <p className="text-sm text-content-muted font-urdu-body">
              جوڑے کا پینل لوڈ ہو رہا ہے...
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 404 Invalid Link
  if (result?.kind === 'invalid') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-canvas text-content p-6">
        <div className="max-w-md w-full bg-surface border border-border rounded-2xl p-8 text-center shadow-card">
          <div className="w-14 h-14 rounded-full bg-accent-subtle border border-accent/40 flex items-center justify-center mx-auto mb-4 text-accent-hover">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold font-serif text-primary mb-2">
            Link Not Valid
          </h1>
          <p className="text-base font-urdu-heading text-primary mb-3">
            یہ لنک درست نہیں ہے۔
          </p>
          <p className="text-sm text-content-muted leading-relaxed">
            Please check the link you received or ask the organizer for a fresh link.
          </p>
        </div>
      </div>
    );
  }

  // 410 Expired or Disabled
  if (result?.kind === 'unavailable') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-canvas text-content p-6">
        <div className="max-w-md w-full bg-surface border border-border rounded-2xl p-8 text-center shadow-card">
          <div className="w-14 h-14 rounded-full bg-primary-subtle border border-accent/40 flex items-center justify-center mx-auto mb-4 text-primary">
            <HeartHandshake className="w-7 h-7 text-accent" />
          </div>
          <h1 className="text-xl font-bold font-serif text-primary mb-2">
            Couple Link Closed
          </h1>
          <p className="text-base font-urdu-heading text-primary mb-3">
            یہ جوڑے کا لنک اب دستیاب نہیں ہے۔
          </p>
          <p className="text-sm text-content-muted leading-relaxed">
            This couple panel has expired or been turned off by the organizer.
          </p>
        </div>
      </div>
    );
  }

  // 503 Not Configured
  if (result?.kind === 'not_configured') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-canvas text-content p-6">
        <div className="max-w-md w-full bg-surface border border-border rounded-2xl p-8 text-center shadow-card">
          <div className="w-14 h-14 rounded-full bg-accent-subtle border border-accent/40 flex items-center justify-center mx-auto mb-4 text-accent-hover">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold font-serif text-primary mb-2">
            Service Unavailable
          </h1>
          <p className="text-base font-urdu-heading text-primary mb-3">
            سروس فی الوقت دستیاب نہیں ہے۔
          </p>
          <p className="text-sm text-content-muted leading-relaxed">
            Please contact the organizer to complete the setup.
          </p>
        </div>
      </div>
    );
  }

  // Error with Retry
  if (!loadedData || result?.kind === 'error') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-canvas text-content p-6">
        <div className="max-w-md w-full bg-surface border border-border rounded-2xl p-8 text-center shadow-card">
          <div className="w-14 h-14 rounded-full bg-error-subtle border border-error/30 flex items-center justify-center mx-auto mb-4 text-error">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold font-serif text-primary mb-2">
            Could Not Load Panel
          </h1>
          <p className="text-base font-urdu-heading text-primary mb-3">
            پینل لوڈ نہیں ہو سکا۔
          </p>
          <p className="text-sm text-content-muted leading-relaxed mb-6">
            Please check your internet connection and try again.
          </p>
          <button
            type="button"
            onClick={() => loadPanel(false)}
            className="min-h-[48px] px-6 rounded-xl bg-primary hover:bg-primary-hover text-primary-content text-sm font-semibold shadow-card inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Try Again / دوبارہ کوشش</span>
          </button>
        </div>
      </div>
    );
  }

  const validUntilDate = loadedData.expiresAt
    ? new Intl.DateTimeFormat(isUr ? 'ur-PK' : 'en-PK', {
        timeZone: 'Asia/Karachi',
        dateStyle: 'full',
        timeStyle: 'short',
      }).format(new Date(new Date(loadedData.expiresAt).getTime() + HOST_GRACE_MS))
    : '';

  return (
    <div
      dir={isUr ? 'rtl' : 'ltr'}
      className={`min-h-screen bg-canvas text-content pb-14 ${isUr ? 'font-urdu-body' : 'font-sans'}`}
    >
      {/* a) Header with couple's names and valid-until date */}
      <header className="bg-surface border-b border-border shadow-card">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-accent-hover mb-1">
              {isUr ? 'شادی کا نجی مہمان پینل' : 'Private Wedding Guest Panel'}
            </p>
            <h1 className={`text-2xl sm:text-3xl font-bold text-primary ${isUr ? 'font-urdu-heading' : 'font-serif'}`}>
              {loadedData.coupleTitle}
            </h1>
          </div>

          {validUntilDate && (
            <div className="inline-flex items-center gap-2 text-xs sm:text-sm text-content-muted bg-canvas-subtle border border-border rounded-xl px-3.5 py-2 self-start sm:self-auto">
              <Calendar className="w-4 h-4 text-accent shrink-0" />
              <span>
                {isUr ? `یہ لنک ${validUntilDate} تک کام کرے گا` : `Works until ${validUntilDate}`}
              </span>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Global action error alert if any */}
        {actionFeedbackError && (
          <div className="p-4 rounded-xl bg-error-subtle border border-error/30 text-error text-sm flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{actionFeedbackError}</span>
          </div>
        )}

        {/* b) Four Stat Cards */}
        <section aria-label={isUr ? 'اعداد و شمار' : 'Overview'}>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-card">
              <div className="flex items-center justify-between text-content-muted mb-2">
                <span className="text-xs sm:text-sm font-semibold">
                  {isUr ? 'مہمان' : 'Guests'}
                </span>
                <Users className="w-4 h-4 text-accent" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-content tabular-nums">
                {loadedData.stats.guests}
              </p>
            </div>

            <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-card">
              <div className="flex items-center justify-between text-content-muted mb-2">
                <span className="text-xs sm:text-sm font-semibold">
                  {isUr ? 'بھیجے گئے' : 'Sent'}
                </span>
                <Send className="w-4 h-4 text-accent" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-content tabular-nums">
                {loadedData.stats.sent}
              </p>
            </div>

            <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-card">
              <div className="flex items-center justify-between text-content-muted mb-2">
                <span className="text-xs sm:text-sm font-semibold">
                  {isUr ? 'جوابات' : 'Responded'}
                </span>
                <MessageSquare className="w-4 h-4 text-accent" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-content tabular-nums">
                {loadedData.stats.responded}
              </p>
            </div>

            <div className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-card">
              <div className="flex items-center justify-between text-content-muted mb-2">
                <span className="text-xs sm:text-sm font-semibold">
                  {isUr ? 'شرکت کریں گے' : 'Attending'}
                </span>
                <CheckCircle2 className="w-4 h-4 text-success" />
              </div>
              <p className="text-2xl sm:text-3xl font-bold text-success tabular-nums">
                {loadedData.stats.attending}
              </p>
              <p className="text-xs text-content-muted mt-1 tabular-nums">
                {isUr
                  ? `کل ${loadedData.stats.totalPeople} افراد`
                  : `${loadedData.stats.totalPeople} total people`}
              </p>
            </div>
          </div>
        </section>

        {/* c) "Send to everyone" card */}
        <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-card space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-subtle border border-accent/30 flex items-center justify-center text-accent-hover shrink-0">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className={`text-lg font-bold text-content ${isUr ? 'font-urdu-heading text-primary' : 'font-serif'}`}>
                {isUr ? 'سب کو ایک ساتھ بھیجیں' : 'Send to everyone'}
              </h2>
              <p className="text-xs sm:text-sm text-content-muted">
                {isUr
                  ? 'یہ عام لنک ہے — اس لنک سے کھولنے والے مہمانوں کو کارڈ پر "محترم مہمان" نظر آئے گا۔'
                  : 'Guests opening this common link will see "Respected Guest" on the card.'}
              </p>
            </div>
          </div>

          {loadedData.commonUrl ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-canvas border border-border font-mono text-xs text-primary break-all select-all">
                {loadedData.commonUrl}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleCopyText(loadedData.commonUrl!, 'common')}
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-surface hover:bg-canvas-subtle border border-border text-content text-sm font-semibold shadow-card flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer"
                >
                  {copiedId === 'common' ? (
                    <Check className="w-4 h-4 text-success" />
                  ) : (
                    <Copy className="w-4 h-4 text-accent" />
                  )}
                  <span>
                    {copiedId === 'common'
                      ? isUr
                        ? 'کاپی ہو گیا!'
                        : 'Copied!'
                      : isUr
                        ? 'لنک کاپی کریں'
                        : 'Copy'}
                  </span>
                </button>

                <a
                  href={buildCommonWhatsAppUrl(loadedData.coupleTitle, loadedData.commonUrl, isUr)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-success hover:bg-success-hover text-success-content text-sm font-semibold shadow-card flex items-center justify-center gap-2 transition-all active:scale-95"
                >
                  <MessageCircle className="w-5 h-5" />
                  <span>{isUr ? 'واٹس ایپ پر بھیجیں' : 'Send on WhatsApp'}</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-canvas-subtle border border-border text-xs sm:text-sm text-content-muted">
              {isUr
                ? 'عام دعوتی لنک فی الحال غیر فعال ہے۔ آپ نیچے ہر مہمان کے لیے ذاتی لنک بنا سکتے ہیں۔'
                : 'The common invitation link is currently turned off. You can add guests below to create personal links.'}
            </div>
          )}
        </section>

        {/* Background music (optional) card */}
        <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-card space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-subtle border border-accent/30 flex items-center justify-center text-accent-hover shrink-0">
              <Music className="w-5 h-5" />
            </div>
            <div>
              <h2 className={`text-lg font-bold text-content ${isUr ? 'font-urdu-heading text-primary' : 'font-serif'}`}>
                {isUr ? 'پس منظر کی موسیقی (اختیاری)' : 'Background music (optional)'}
              </h2>
              <p className="text-xs sm:text-sm text-content-muted leading-relaxed">
                {isUr
                  ? 'اپنی پسند کا MP3 شامل کریں۔ مہمان جیسے ہی کھولنے کے لیے ٹیپ کریں گے یہ چلنا شروع ہو جائے گا۔ زیادہ سے زیادہ 4 MB۔ براہِ کرم وہی موسیقی لگائیں جس کا آپ کو حق ہو۔'
                  : 'Add your favourite MP3. It starts playing when guests tap to open the invitation. Max 4 MB (about 4 minutes at 128 kbps). Please use music you have the right to play.'}
              </p>
            </div>
          </div>

          <input
            ref={musicInputRef}
            type="file"
            accept=".mp3,audio/mpeg"
            onChange={handleMusicFileChange}
            disabled={musicUploading || musicDeleting}
            className="sr-only"
            aria-label={isUr ? 'MP3 فائل چنیں' : 'Choose MP3 file'}
          />

          <div aria-live="polite">
            {musicNotice && (
              <div
                className={`p-3.5 rounded-xl border text-sm flex items-start gap-2.5 ${
                  musicNotice.kind === 'error'
                    ? 'bg-error-subtle border-error/30 text-error'
                    : 'bg-success-subtle border-success/30 text-success'
                }`}
              >
                {musicNotice.kind === 'error' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{musicNotice.text}</span>
              </div>
            )}
          </div>

          {!loadedData.music ? (
            <button
              type="button"
              onClick={() => musicInputRef.current?.click()}
              disabled={musicUploading || musicDeleting}
              className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-primary hover:bg-primary-hover text-primary-content text-sm font-bold shadow-card flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60"
            >
              {musicUploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>
                {musicUploading
                  ? isUr
                    ? 'اپ لوڈ ہو رہا ہے...'
                    : 'Uploading...'
                  : isUr
                    ? 'MP3 فائل چنیں'
                    : 'Choose MP3 file'}
              </span>
            </button>
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-canvas border border-border space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-content truncate min-w-0">
                    {loadedData.music.name}
                  </p>
                  <span className="text-xs text-content-muted shrink-0 tabular-nums" dir="ltr">
                    {(loadedData.music.size / (1024 * 1024)).toFixed(1)} MB
                  </span>
                </div>
                <audio
                  key={loadedData.music.url}
                  controls
                  preload="metadata"
                  src={loadedData.music.url}
                  className="w-full"
                />
              </div>

              {confirmDeleteMusic ? (
                <div className="p-3.5 rounded-xl bg-error-subtle border border-error/30 space-y-2.5">
                  <p className="text-xs sm:text-sm font-semibold text-error">
                    {isUr
                      ? 'کیا موسیقی ہٹا دیں؟ مہمانوں کو دعوت نامہ بغیر موسیقی کے نظر آئے گا۔'
                      : 'Remove the music? Guests will see the invitation without music.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteMusic(false)}
                      disabled={musicDeleting || musicUploading}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-surface border border-border text-xs sm:text-sm font-semibold text-content cursor-pointer disabled:opacity-60"
                    >
                      {isUr ? 'منسوخ' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveMusic}
                      disabled={musicDeleting || musicUploading}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-error hover:bg-error-hover text-error-content text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {musicDeleting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{isUr ? 'ہاں، ہٹائیں' : 'Yes, Remove'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => musicInputRef.current?.click()}
                    disabled={musicUploading || musicDeleting}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-surface hover:bg-canvas-subtle border border-border text-primary text-sm font-semibold shadow-card flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                  >
                    {musicUploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4 text-accent" />
                    )}
                    <span>
                      {musicUploading
                        ? isUr
                          ? 'اپ لوڈ ہو رہا ہے...'
                          : 'Uploading...'
                        : isUr
                          ? 'MP3 بدلیں'
                          : 'Change MP3'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMusicNotice(null);
                      setConfirmDeleteMusic(true);
                    }}
                    disabled={musicUploading || musicDeleting}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-surface hover:bg-error-subtle border border-border hover:border-error/40 text-content-muted hover:text-error text-sm font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{isUr ? 'ہٹائیں' : 'Remove'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* d) "Add guest" form */}
        <section className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-card space-y-4">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5 text-primary shrink-0" />
            <h2 className={`text-lg sm:text-xl font-bold text-content ${isUr ? 'font-urdu-heading text-primary' : 'font-serif'}`}>
              {isUr ? 'نیا مہمان شامل کریں' : 'Add guest'}
            </h2>
          </div>

          <p className="text-xs sm:text-sm text-content-muted">
            {isUr
              ? 'ہر مہمان کو اپنا الگ ذاتی لنک ملے گا جس پر ان کا نام لکھا ہوگا۔'
              : 'Each guest gets a personal invitation link showing their own name.'}
          </p>

          {formError && (
            <div className="p-3.5 rounded-xl bg-error-subtle border border-error/30 text-error text-sm flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-1" />
              <span>{formError}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddGuest(true);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="host-guest-name"
                  className="block text-sm font-semibold text-content mb-1.5"
                >
                  {isUr ? 'مہمان کا نام' : 'Name'}{' '}
                  <span className="text-error">*</span>
                </label>
                <input
                  id="host-guest-name"
                  type="text"
                  maxLength={80}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder={isUr ? 'مثلاً چچا طارق اور فیملی' : 'e.g. Uncle Tariq & Family'}
                  disabled={submittingMode !== null}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-canvas border border-border text-content placeholder:text-content-subtle focus:outline-none focus:border-primary text-base"
                />
              </div>

              <div>
                <label
                  htmlFor="host-guest-phone"
                  className="block text-sm font-semibold text-content mb-1.5"
                >
                  {isUr ? 'فون نمبر (اختیاری)' : 'Phone (optional)'}
                </label>
                <input
                  id="host-guest-phone"
                  type="tel"
                  dir="ltr"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="03XX XXXXXXX"
                  disabled={submittingMode !== null}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-canvas border border-border text-content placeholder:text-content-subtle focus:outline-none focus:border-primary text-base"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="submit"
                disabled={submittingMode !== null}
                className="flex-1 min-h-[54px] px-6 py-3 rounded-xl bg-success hover:bg-success-hover text-success-content text-base font-bold shadow-card flex items-center justify-center gap-2.5 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60"
              >
                {submittingMode === 'whatsapp' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <MessageCircle className="w-5 h-5 shrink-0" />
                )}
                <span>
                  {isUr ? 'شامل کریں اور واٹس ایپ پر بھیجیں' : 'Add and send on WhatsApp'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleAddGuest(false)}
                disabled={submittingMode !== null}
                className="min-h-[54px] px-6 py-3 rounded-xl bg-surface hover:bg-canvas-subtle border border-border text-primary text-sm font-bold shadow-card flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60"
              >
                {submittingMode === 'add' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <UserPlus className="w-4 h-4 text-accent" />
                )}
                <span>{isUr ? 'صرف شامل کریں' : 'Add only'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Two-column desktop / stacked mobile: Guest List + Responses List */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* e) Guest List (newest first) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className={`text-lg sm:text-xl font-bold text-content ${isUr ? 'font-urdu-heading text-primary' : 'font-serif'}`}>
                {isUr ? 'مہمانوں کی فہرست' : 'Guests'}
              </h2>
              <span className="text-xs font-semibold text-content-muted tabular-nums">
                {loadedData.guests.length}
              </span>
            </div>

            {loadedData.guests.length === 0 ? (
              <div className="bg-surface border border-dashed border-border rounded-2xl p-8 text-center shadow-card">
                <Users className="w-8 h-8 text-accent mx-auto mb-2.5" />
                <p className="text-sm font-semibold text-content mb-1">
                  {isUr ? 'ابھی تک کوئی مہمان شامل نہیں کیا گیا' : 'No guests added yet'}
                </p>
                <p className="text-xs text-content-muted">
                  {isUr
                    ? 'اوپر موجود فارم سے اپنا پہلا مہمان شامل کریں۔'
                    : 'Use the form above to add your first guest and send their link.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {loadedData.guests.map((g) => {
                  const isBusy = busyGuestId === g.id;
                  const rememberedPhone = sessionPhonesRef.current.get(g.id);
                  const waUrl = buildGuestWhatsAppUrl(
                    loadedData.coupleTitle,
                    g.name,
                    g.url,
                    isUr,
                    rememberedPhone
                  );

                  let statusLabel = '';
                  let statusClass = '';
                  if (g.status === 'attending') {
                    statusLabel = isUr ? 'شرکت کریں گے' : 'Attending';
                    statusClass = 'bg-success-subtle text-success border-success/30';
                  } else if (g.status === 'declined') {
                    statusLabel = isUr ? 'شرکت نہیں کریں گے' : 'Not attending';
                    statusClass = 'bg-error-subtle text-error border-error/30';
                  } else if (g.sent) {
                    statusLabel = isUr ? 'واٹس ایپ میں کھولا گیا' : 'Opened in WhatsApp';
                    statusClass = 'bg-accent-subtle text-accent-hover border-accent/40';
                  } else {
                    statusLabel = isUr ? 'نہیں بھیجا گیا' : 'Not sent';
                    statusClass = 'bg-canvas-subtle text-content-muted border-border';
                  }

                  return (
                    <article
                      key={g.id}
                      className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-card space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <h3 className="text-base font-bold text-content break-words">
                            {g.name}
                          </h3>
                          {g.phoneHint && (
                            <p className="text-xs text-content-muted flex items-center gap-1" dir="ltr">
                              <Phone className="w-3 h-3 text-accent shrink-0" />
                              <span className="tabular-nums">•••{g.phoneHint}</span>
                            </p>
                          )}
                        </div>

                        <span
                          className={`inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-lg border shrink-0 ${statusClass}`}
                        >
                          {statusLabel}
                        </span>
                      </div>

                      {confirmDeleteId === g.id ? (
                        <div className="p-3 rounded-xl bg-error-subtle border border-error/30 space-y-2">
                          <p className="text-xs font-semibold text-error">
                            {isUr
                              ? `کیا آپ واقعی "${g.name}" اور ان کا جواب حذف کرنا چاہتے ہیں؟`
                              : `Remove "${g.name}" and their personal link?`}
                          </p>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={isBusy}
                              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-surface border border-border text-xs font-semibold text-content cursor-pointer"
                            >
                              {isUr ? 'منسوخ' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteGuest(g.id)}
                              disabled={isBusy}
                              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-error hover:bg-error-hover text-error-content text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>{isUr ? 'ہاں، حذف کریں' : 'Yes, Delete'}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              handleMarkExistingGuestSent(g.id);
                            }}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-success hover:bg-success-hover text-success-content text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95"
                          >
                            <MessageCircle className="w-4 h-4 shrink-0" />
                            <span>{isUr ? 'واٹس ایپ پر بھیجیں' : 'Send on WhatsApp'}</span>
                          </a>

                          <button
                            type="button"
                            onClick={() => handleCopyText(g.url, g.id)}
                            disabled={isBusy}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-canvas-subtle hover:bg-surface-hover border border-border text-content text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                          >
                            {copiedId === g.id ? (
                              <Check className="w-3.5 h-3.5 text-success" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-accent" />
                            )}
                            <span>
                              {copiedId === g.id
                                ? isUr
                                  ? 'کاپی ہو گیا!'
                                  : 'Copied!'
                                : isUr
                                  ? 'لنک کاپی کریں'
                                  : 'Copy link'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRegenerateGuest(g.id)}
                            disabled={isBusy}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-surface hover:bg-canvas-subtle border border-border text-primary text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 text-accent ${isBusy ? 'animate-spin' : ''}`} />
                            <span>{isUr ? 'نیا لنک' : 'New link'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(g.id)}
                            disabled={isBusy}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-surface hover:bg-error-subtle border border-border hover:border-error/40 text-content-muted hover:text-error text-xs font-semibold flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{isUr ? 'حذف' : 'Delete'}</span>
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* f) Responses List */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className={`text-lg sm:text-xl font-bold text-content ${isUr ? 'font-urdu-heading text-primary' : 'font-serif'}`}>
                {isUr ? 'مہمانوں کے جوابات' : 'Responses'}
              </h2>
              <span className="text-xs font-semibold text-content-muted tabular-nums">
                {loadedData.responses.length}
              </span>
            </div>

            {loadedData.responses.length === 0 ? (
              <div className="bg-surface border border-dashed border-border rounded-2xl p-8 text-center shadow-card">
                <MessageSquare className="w-8 h-8 text-accent mx-auto mb-2.5" />
                <p className="text-sm font-semibold text-content mb-1">
                  {isUr ? 'ابھی تک کوئی جواب موصول نہیں ہوا' : 'No responses yet'}
                </p>
                <p className="text-xs text-content-muted">
                  {isUr
                    ? 'جب مہمان اپنا دعوت نامہ کھول کر جواب دیں گے تو ان کی تفصیل یہاں نظر آئے گی۔'
                    : 'Guest replies will appear here as soon as they submit their RSVP.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {loadedData.responses.map((r, index) => {
                  let peopleLabel = '';
                  if (r.party?.mode === 'count' && typeof r.party.count === 'number') {
                    peopleLabel = isUr
                      ? `${r.party.count} مہمان`
                      : `${r.party.count} ${r.party.count === 1 ? 'guest' : 'guests'}`;
                  } else if (r.party?.mode === 'family') {
                    peopleLabel = isUr ? 'اہلِ خانہ کے ساتھ' : 'With family';
                  } else {
                    peopleLabel = isUr ? 'تعداد درج نہیں' : 'Not specified';
                  }

                  const formattedTime = formatPakistanDateTime(r.createdAt, isUr);

                  return (
                    <article
                      key={`${r.guestName}-${r.createdAt}-${index}`}
                      className="bg-surface border border-border rounded-2xl p-4 sm:p-5 shadow-card space-y-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-content break-words">
                          {r.guestName}
                        </h3>

                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border shrink-0 ${
                            r.attending
                              ? 'bg-success-subtle text-success border-success/30'
                              : 'bg-error-subtle text-error border-error/30'
                          }`}
                        >
                          {r.attending ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {r.attending
                              ? isUr
                                ? 'شرکت کریں گے'
                                : 'Attending'
                              : isUr
                                ? 'شرکت نہیں کریں گے'
                                : 'Not attending'}
                          </span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-content-muted">
                        <span className="font-medium text-content">
                          {peopleLabel}
                        </span>
                        {formattedTime && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-accent shrink-0" />
                            <span>{formattedTime}</span>
                          </span>
                        )}
                      </div>

                      {r.message && (
                        <p className="text-sm text-content bg-canvas-subtle border border-border-subtle rounded-xl p-3 leading-relaxed break-words">
                          {r.message}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};
