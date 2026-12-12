import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Edit, Loader2, AlertCircle } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { checkAdminAuth } from '../api/auth';
import { getWedding, WeddingRecord } from '../api/weddings';
import { getTemplate } from '../../templates';
import { PublicInvitationData } from '../api/invites';
import { buildTemplateData } from '../utils/invitationData';

export const WeddingPreviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { isUrdu, language, setLanguage } = useLanguage();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [wedding, setWedding] = useState<WeddingRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Allow preview-specific language switching
  const [previewLang, setPreviewLang] = useState<'en' | 'ur'>(language);

  useEffect(() => {
    let isMounted = true;
    checkAdminAuth().then((authenticated) => {
      if (!isMounted) return;
      if (!authenticated) {
        navigate('/admin', { replace: true });
        return;
      }

      if (id) {
        getWedding(id)
          .then((w) => {
            if (!isMounted) return;
            setWedding(w);
            setPreviewLang(w.language || language);
          })
          .catch((err) => {
            if (!isMounted) return;
            setError(err.message || 'Failed to load wedding for preview');
          })
          .finally(() => {
            if (!isMounted) return;
            setLoading(false);
          });
      }
    });

    return () => {
      isMounted = false;
    };
  }, [id, navigate, language]);

  if (loading) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center bg-canvas">
        <div className="flex items-center gap-2.5 text-content-muted text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
          <span className={isUrdu ? 'font-urdu-body' : ''}>
            {isUrdu ? 'پریویو تیار ہو رہا ہے...' : 'Generating invitation preview...'}
          </span>
        </div>
      </div>
    );
  }

  if (error || !wedding) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <div className="w-12 h-12 rounded-full bg-error/10 text-error flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-content mb-2">{error || 'Wedding not found'}</h2>
        <Link
          to="/admin/dashboard"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-content text-xs font-semibold mt-4"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Dashboard</span>
        </Link>
      </div>
    );
  }

  const template = getTemplate(wedding.designSlug) || getTemplate('emerald-royale');
  if (!template) {
    return (
      <div className="p-8 text-center">
        <p>Template not found for slug: {wedding.designSlug}</p>
        <Link to="/admin/dashboard" className="text-primary underline">Return to Dashboard</Link>
      </div>
    );
  }

  const TemplateComponent = template.component;

  // Convert admin wedding record to PublicInvitationData and call buildTemplateData for 100% parity
  const publicInvData: PublicInvitationData = {
    groomName: wedding.groomName,
    groomFatherName: wedding.groomFatherName,
    brideName: wedding.brideName,
    brideFatherName: wedding.brideFatherName,
    language: wedding.language || 'en',
    designSlug: wedding.designSlug,
    guestLabel: previewLang === 'ur' ? 'محترم مہمان' : 'Respected Guest',
    musicUrl: wedding.musicId ? `/api/audio/${wedding.musicId}` : null,
    events: (wedding.events || []).map((e) => ({
      type: e.type,
      startsAt: typeof e.startsAt === 'string' ? e.startsAt : new Date(e.startsAt).toISOString(),
      venueName: e.venueName,
      venueAddress: e.venueAddress || '',
      venueImageUrl: e.venueImageId ? `/api/images/${e.venueImageId}` : null,
      mapUrl: e.mapUrl,
    })),
  };

  const templateData = buildTemplateData(publicInvData, template.code);

  return (
    <div className="relative min-h-screen bg-canvas">
      {/* Top Preview Admin Navigation Bar */}
      <div className="sticky top-20 z-40 bg-surface/95 backdrop-blur-md border-b border-border py-3 px-4 sm:px-8 shadow-sm">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/admin/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-content-muted hover:text-primary transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className={isUrdu ? 'font-urdu-body' : ''}>{isUrdu ? 'ڈیش بورڈ' : 'Dashboard'}</span>
            </Link>
            <span className="text-border">|</span>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-primary-subtle text-primary border border-accent/30 font-mono">
                {template.code}
              </span>
              <span className="text-xs font-bold text-content font-serif">
                {wedding.displayTitle}
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-accent-subtle text-accent-hover hidden sm:inline">
                Admin Live Preview
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Language Switcher for Preview Testing */}
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-canvas border border-border">
              <button
                type="button"
                onClick={() => setPreviewLang('en')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                  previewLang === 'en'
                    ? 'bg-primary text-primary-content shadow-xs'
                    : 'text-content-muted hover:text-content'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setPreviewLang('ur')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                  previewLang === 'ur'
                    ? 'bg-primary text-primary-content shadow-xs'
                    : 'text-content-muted hover:text-content'
                }`}
              >
                اردو
              </button>
            </div>

            {/* Edit Button */}
            <Link
              to={`/admin/weddings/${wedding.id || (wedding as any)._id}/edit`}
              className="min-h-[38px] px-3.5 rounded-xl bg-surface hover:bg-canvas border border-border text-xs font-semibold text-content flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Edit className="w-3.5 h-3.5 text-accent" />
              <span className={isUrdu ? 'font-urdu-body' : ''}>{isUrdu ? 'ترمیم کریں' : 'Edit Couple'}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Render Chosen Template with Real Data */}
      <div className="w-full">
        <TemplateComponent
          data={templateData}
          language={previewLang}
          guestName={previewLang === 'ur' ? 'محترم و مکرم مہمان' : 'Respected Guest'}
          isCommonLink={false}
          rsvp={{
            initial: null,
            isDemo: true,
            submit: async () => ({ ok: true }),
          }}
        />
      </div>
    </div>
  );
};
