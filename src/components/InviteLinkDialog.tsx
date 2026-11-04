import React, { useEffect, useState } from 'react';
import {
  X,
  Link as LinkIcon,
  Copy,
  Check,
  ExternalLink,
  MessageCircle,
  ShieldOff,
  RefreshCw,
  Loader2,
  AlertCircle,
  Calendar,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import {
  getInviteLink,
  createInviteLink,
  revokeInviteLink,
  regenerateInviteLink,
  InviteLinkResponse,
  InviteSecretNotConfiguredError,
} from '../api/invites';
import { DatabaseUnavailableError } from '../api/weddings';

interface InviteLinkDialogProps {
  weddingId: string;
  weddingTitle: string;
  isReady: boolean;
  onClose: () => void;
}

export const InviteLinkDialog: React.FC<InviteLinkDialogProps> = ({
  weddingId,
  weddingTitle,
  isReady,
  onClose,
}) => {
  const { isUrdu } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [linkData, setLinkData] = useState<InviteLinkResponse | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Confirmations
  const [showRevokeConfirm, setShowRevokeConfirm] = useState(false);
  const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false);

  const fetchLink = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getInviteLink(weddingId);
      setLinkData(res);
    } catch (err: any) {
      handleError(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLink();
  }, [weddingId]);

  const handleError = (err: any) => {
    if (err instanceof InviteSecretNotConfiguredError || err?.code === 'InviteLinkNotConfigured') {
      setError(
        isUrdu
          ? 'دعوتی لنک سروس ترتیب نہیں دی گئی۔ برائے مہربانی ورسل (Vercel) کی سیٹنگز میں INVITE_LINK_SECRET نامی ویری ایبل شامل کر کے دوبارہ ڈیپلائے کریں۔'
          : 'Invitation link service is not configured. Please add INVITE_LINK_SECRET in Vercel environment variables and redeploy.'
      );
    } else if (
      err instanceof DatabaseUnavailableError ||
      err?.code === 'DatabaseUnavailable' ||
      err?.status === 503
    ) {
      setError(
        isUrdu
          ? 'اس وقت ڈیٹا بیس سے رابطہ نہیں ہو پا رہا ہے۔ براہ کرم ایک منٹ بعد دوبارہ کوشش کیجیے۔'
          : 'Cannot reach the database right now. Please try again in a minute.'
      );
    } else {
      setError(err?.message || (isUrdu ? 'خرابی پیش آئی۔ دوبارہ کوشش کیجیے۔' : 'An error occurred. Please try again.'));
    }
  };

  const handleCreate = async () => {
    setActionLoading(true);
    setError(null);
    try {
      const res = await createInviteLink(weddingId);
      setLinkData(res);
    } catch (err: any) {
      handleError(err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRevoke = async () => {
    setActionLoading(true);
    setError(null);
    try {
      const res = await revokeInviteLink(weddingId);
      setLinkData(res);
      setShowRevokeConfirm(false);
    } catch (err: any) {
      handleError(err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleRegenerate = async () => {
    setActionLoading(true);
    setError(null);
    try {
      const res = await regenerateInviteLink(weddingId);
      setLinkData(res);
      setShowRegenerateConfirm(false);
    } catch (err: any) {
      handleError(err);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopy = () => {
    if (!linkData?.url) return;
    navigator.clipboard.writeText(linkData.url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const formattedExpiry = linkData?.expiresAt
    ? new Intl.DateTimeFormat(isUrdu ? 'ur-PK' : 'en-PK', {
        timeZone: 'Asia/Karachi',
        dateStyle: 'full',
        timeStyle: 'short',
      }).format(new Date(linkData.expiresAt))
    : '';

  const whatsappMessage = linkData?.url
    ? `Salam! You are cordially invited to the wedding celebration of ${weddingTitle}.\n\nView the invitation card here:\n${linkData.url}`
    : '';

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-surface border border-border rounded-2xl max-w-lg w-full p-6 shadow-modal space-y-5 relative">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-content-muted hover:text-content p-1.5 rounded-xl hover:bg-canvas transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Dialog Header */}
        <div className="flex items-center gap-3 pr-8">
          <div className="w-10 h-10 rounded-xl bg-primary-subtle border border-accent/30 flex items-center justify-center text-primary shrink-0">
            <LinkIcon className="w-5 h-5 text-accent" />
          </div>
          <div>
            <h3 className={`text-lg font-bold text-content ${isUrdu ? 'font-urdu-heading text-primary' : 'font-serif'}`}>
              {isUrdu ? 'دعوتی لنک (پبلک انویٹیشن)' : 'Public Invitation Link'}
            </h3>
            <p className="text-xs text-content-muted font-mono">{weddingTitle}</p>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3.5 rounded-xl bg-error/10 border border-error/30 text-error text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className={`leading-relaxed ${isUrdu ? 'font-urdu-body' : ''}`}>{error}</span>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="py-10 text-center flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <p className={`text-xs text-content-muted ${isUrdu ? 'font-urdu-body' : ''}`}>
              {isUrdu ? 'دعوتی لنک لوڈ ہو رہا ہے...' : 'Loading invitation link...'}
            </p>
          </div>
        ) : !isReady ? (
          /* Not Ready State */
          <div className="bg-canvas-subtle p-5 rounded-xl border border-border space-y-3 text-center">
            <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h4 className={`text-sm font-bold text-content ${isUrdu ? 'font-urdu-heading' : 'font-serif'}`}>
              {isUrdu ? 'تفصیلات نامکمل ہیں' : 'Details Incomplete'}
            </h4>
            <p className={`text-xs text-content-muted leading-relaxed ${isUrdu ? 'font-urdu-body' : ''}`}>
              {isUrdu
                ? 'دعوتی لنک بنانے کے لیے دولہا، دلہن، والدین کے نام، ڈیزائن، اور کم از کم ایک تقریب کی مکمل تفصیلات درج ہونا ضروری ہیں۔'
                : 'Please complete all couple names, design choice, and at least 1 wedding event before generating a public link.'}
            </p>
          </div>
        ) : !linkData?.enabled || !linkData?.url ? (
          /* Link Not Created Yet State */
          <div className="space-y-4 text-center py-3">
            <div className="p-4 rounded-xl bg-primary-subtle/50 border border-accent/20 text-xs text-content-muted leading-relaxed">
              <Sparkles className="w-4 h-4 text-accent mx-auto mb-1.5" />
              <span className={isUrdu ? 'font-urdu-body' : ''}>
                {isUrdu
                  ? 'دعوتی لنک کی مدد سے کلائنٹ اور ان کے مہمان بنا کسی لاگ ان کے مکمل انویٹیشن کارڈ دیکھ سکتے ہیں۔'
                  : 'Creating a public link allows guests to view the standalone wedding invitation card directly.'}
              </span>
            </div>

            <button
              onClick={handleCreate}
              disabled={actionLoading}
              className="min-h-[52px] w-full py-3 px-6 rounded-xl bg-primary hover:bg-primary-hover text-primary-content text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99]"
            >
              {actionLoading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <LinkIcon className="w-5 h-5 text-accent" />
              )}
              <span className={isUrdu ? 'font-urdu-heading' : 'font-serif'}>
                {isUrdu ? 'دعوتی لنک بنائیں' : 'Create Public Link'}
              </span>
            </button>
          </div>
        ) : (
          /* Link Created & Active State */
          <div className="space-y-4">
            {/* Read-Only Link Box */}
            <div className="space-y-1.5">
              <label className={`text-xs font-semibold text-content-muted block ${isUrdu ? 'font-urdu-body' : ''}`}>
                {isUrdu ? 'دعوتی ویب سائٹ لنک:' : 'Invitation Link:'}
              </label>
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-canvas border border-border font-mono text-xs text-primary break-all">
                <span className="flex-1 select-all break-all">{linkData.url}</span>
              </div>
            </div>

            {/* Expiry Badge */}
            {formattedExpiry && (
              <div className="flex items-center gap-2 text-[11px] text-content-muted bg-canvas-subtle p-2.5 rounded-lg border border-border">
                <Calendar className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className={isUrdu ? 'font-urdu-body' : ''}>
                  {isUrdu ? `یہ لنک ${formattedExpiry} تک فعال رہے گا` : `This link works until ${formattedExpiry}`}
                </span>
              </div>
            )}

            {/* Primary Action Buttons: Copy, WhatsApp, Open */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-content text-xs font-semibold shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
              >
                {copied ? <Check className="w-4 h-4 text-accent" /> : <Copy className="w-4 h-4 text-accent" />}
                <span className={isUrdu ? 'font-urdu-body' : ''}>
                  {copied ? (isUrdu ? 'کاپی ہو گیا!' : 'Copied!') : isUrdu ? 'کاپی کریں' : 'Copy'}
                </span>
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white text-xs font-semibold shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                <MessageCircle className="w-4 h-4" />
                <span className={isUrdu ? 'font-urdu-body' : ''}>{isUrdu ? 'واٹس ایپ' : 'WhatsApp'}</span>
              </a>

              <a
                href={linkData.url}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-3 py-2 rounded-xl bg-surface hover:bg-canvas border border-border text-content text-xs font-semibold shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                <ExternalLink className="w-4 h-4 text-accent" />
                <span className={isUrdu ? 'font-urdu-body' : ''}>{isUrdu ? 'لنک کھولیں' : 'Open Link'}</span>
              </a>
            </div>

            {/* Revoke / Regenerate Confirmations or Triggers */}
            <div className="pt-3 border-t border-border flex flex-col gap-2">
              {showRevokeConfirm ? (
                <div className="p-3 rounded-xl bg-error/10 border border-error/30 space-y-2">
                  <p className={`text-xs text-error font-medium ${isUrdu ? 'font-urdu-body' : ''}`}>
                    {isUrdu
                      ? 'کیا آپ واقعی اس لنک کو غیر فعال کرنا چاہتے ہیں؟'
                      : 'Are you sure you want to disable this link?'}
                  </p>
                  <div className="flex items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setShowRevokeConfirm(false)}
                      className="px-3 py-1 rounded-lg bg-surface border border-border text-xs text-content cursor-pointer"
                    >
                      {isUrdu ? 'منسوخ' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={handleRevoke}
                      disabled={actionLoading}
                      className="px-3 py-1 rounded-lg bg-error text-white text-xs font-semibold cursor-pointer flex items-center gap-1"
                    >
                      {actionLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>{isUrdu ? 'ہاں، غیر فعال کریں' : 'Yes, Disable'}</span>
                    </button>
                  </div>
                </div>
              ) : showRegenerateConfirm ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <p className={`text-xs text-amber-700 font-medium ${isUrdu ? 'font-urdu-body' : ''}`}>
                    {isUrdu
                      ? 'نیا لنک بنانے سے پرانا لنک فوری طور پر کام کرنا بند کر دے گا۔'
                      : 'Creating a new link will instantly invalidate the old link.'}
                  </p>
                  <div className="flex items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setShowRegenerateConfirm(false)}
                      className="px-3 py-1 rounded-lg bg-surface border border-border text-xs text-content cursor-pointer"
                    >
                      {isUrdu ? 'منسوخ' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={handleRegenerate}
                      disabled={actionLoading}
                      className="px-3 py-1 rounded-lg bg-primary text-primary-content text-xs font-semibold cursor-pointer flex items-center gap-1"
                    >
                      {actionLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>{isUrdu ? 'نیا لنک بنائیں' : 'Create New Link'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowRevokeConfirm(true)}
                    className="text-error hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <ShieldOff className="w-3.5 h-3.5" />
                    <span className={isUrdu ? 'font-urdu-body' : ''}>{isUrdu ? 'لنک غیر فعال کریں' : 'Disable Link'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowRegenerateConfirm(true)}
                    className="text-content-muted hover:text-primary hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span className={isUrdu ? 'font-urdu-body' : ''}>{isUrdu ? 'نیا لنک بنائیں' : 'Regenerate Link'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
