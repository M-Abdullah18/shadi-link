import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2, AlertCircle, HeartHandshake, RefreshCw } from 'lucide-react';
import { fetchPublicInvitation, submitPublicRsvp, PublicInvitationData } from '../api/invites';
import { buildTemplateData } from '../utils/invitationData';
import { getTemplate } from '../../templates';

export const PublicInvitationPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();

  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<
    | { kind: 'ok'; data: PublicInvitationData }
    | { kind: 'invalid'; message: string }
    | { kind: 'unavailable'; message: string }
    | { kind: 'not_configured'; message: string }
    | { kind: 'error'; message: string }
    | null
  >(null);

  const loadInvitation = async () => {
    if (!token) {
      setResult({ kind: 'invalid', message: 'No invitation token provided.' });
      setLoading(false);
      return;
    }

    setLoading(true);
    const res = await fetchPublicInvitation(token);
    setResult(res);
    setLoading(false);
  };

  useEffect(() => {
    loadInvitation();
  }, [token]);

  // Handle document title, robots meta, and html dir/lang attributes
  useEffect(() => {
    const originalTitle = document.title;
    const originalDir = document.documentElement.dir;
    const originalLang = document.documentElement.lang;

    // Ensure noindex, nofollow meta tag is present
    let metaRobots = document.querySelector('meta[name="robots"]');
    let createdMeta = false;
    if (!metaRobots) {
      metaRobots = document.createElement('meta');
      metaRobots.setAttribute('name', 'robots');
      metaRobots.setAttribute('content', 'noindex, nofollow');
      document.head.appendChild(metaRobots);
      createdMeta = true;
    } else {
      metaRobots.setAttribute('content', 'noindex, nofollow');
    }

    if (result?.kind === 'ok' && result.data) {
      const { groomName, brideName, language } = result.data;
      document.title = `${groomName} & ${brideName}`;
      document.documentElement.dir = language === 'ur' ? 'rtl' : 'ltr';
      document.documentElement.lang = language || 'en';
    }

    return () => {
      document.title = originalTitle;
      document.documentElement.dir = originalDir;
      document.documentElement.lang = originalLang;
      if (createdMeta && metaRobots && metaRobots.parentNode) {
        metaRobots.parentNode.removeChild(metaRobots);
      }
    };
  }, [result]);

  // Loading State
  if (loading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#FAF9F6] text-[#2C3E35] p-6">
        <div className="flex flex-col items-center text-center gap-4 max-w-sm">
          <div className="w-14 h-14 rounded-full bg-[#1B4D3E]/10 border border-[#C5A059]/40 flex items-center justify-center text-[#1B4D3E] shadow-sm">
            <Loader2 className="w-7 h-7 animate-spin text-[#C5A059]" />
          </div>
          <div>
            <h2 className="text-lg font-serif font-bold text-[#1B4D3E] mb-1">
              Loading Invitation...
            </h2>
            <p className="text-xs text-[#2C3E35]/70 font-urdu-body">
              دعوت نامہ لوڈ ہو رہا ہے...
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 404 Invalid Link State
  if (result?.kind === 'invalid') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#FAF9F6] text-[#2C3E35] p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E0D8] rounded-2xl p-8 text-center shadow-md">
          <div className="w-14 h-14 rounded-full bg-[#C5A059]/10 border border-[#C5A059]/30 flex items-center justify-center mx-auto mb-4 text-[#C5A059]">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold font-serif text-[#1B4D3E] mb-2">
            Link Invalid
          </h1>
          <p className="text-sm font-urdu-heading text-[#1B4D3E] mb-3">
            یہ دعوتی لنک درست نہیں ہے۔
          </p>
          <p className="text-xs text-[#2C3E35]/70 leading-relaxed">
            Please check the invitation link you received or contact the host for an updated link.
          </p>
        </div>
      </div>
    );
  }

  // 410 Link Unavailable / Expired / Revoked
  if (result?.kind === 'unavailable') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#FAF9F6] text-[#2C3E35] p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E0D8] rounded-2xl p-8 text-center shadow-md">
          <div className="w-14 h-14 rounded-full bg-[#1B4D3E]/10 border border-[#C5A059]/30 flex items-center justify-center mx-auto mb-4 text-[#1B4D3E]">
            <HeartHandshake className="w-7 h-7 text-[#C5A059]" />
          </div>
          <h1 className="text-xl font-bold font-serif text-[#1B4D3E] mb-2">
            Invitation Unavailable
          </h1>
          <p className="text-sm font-urdu-heading text-[#1B4D3E] mb-3">
            یہ دعوت نامہ اب دستیاب نہیں ہے۔
          </p>
          <p className="text-xs text-[#2C3E35]/70 leading-relaxed">
            This invitation link has expired or is no longer active.
          </p>
        </div>
      </div>
    );
  }

  // 503 Service Not Configured
  if (result?.kind === 'not_configured') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#FAF9F6] text-[#2C3E35] p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E0D8] rounded-2xl p-8 text-center shadow-md">
          <div className="w-14 h-14 rounded-full bg-amber-50 border border-amber-300 flex items-center justify-center mx-auto mb-4 text-amber-600">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold font-serif text-[#1B4D3E] mb-2">
            Service Temporarily Unavailable
          </h1>
          <p className="text-sm font-urdu-heading text-[#1B4D3E] mb-3">
            دعوت نامہ سروس فی الوقت دستیاب نہیں ہے۔
          </p>
          <p className="text-xs text-[#2C3E35]/70 leading-relaxed">
            The invitation service configuration is missing. Please contact the administrator.
          </p>
        </div>
      </div>
    );
  }

  // Network / Server Error State with Retry
  if (result?.kind === 'error' || !result || result.kind !== 'ok') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#FAF9F6] text-[#2C3E35] p-6">
        <div className="max-w-md w-full bg-white border border-[#E5E0D8] rounded-2xl p-8 text-center shadow-md">
          <div className="w-14 h-14 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mx-auto mb-4 text-red-600">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold font-serif text-[#1B4D3E] mb-2">
            Connection Error
          </h1>
          <p className="text-sm font-urdu-heading text-[#1B4D3E] mb-3">
            دعوت نامہ لوڈ نہیں ہو سکا۔
          </p>
          <p className="text-xs text-[#2C3E35]/70 leading-relaxed mb-6">
            Unable to connect. Please check your internet connection and try again.
          </p>
          <button
            onClick={loadInvitation}
            className="min-h-[44px] px-6 rounded-xl bg-[#1B4D3E] hover:bg-[#153e32] text-white text-xs font-semibold shadow-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Try Again / دوبارہ کوشش</span>
          </button>
        </div>
      </div>
    );
  }

  // Success State: Render Template
  const invitation = result.data;
  const template = getTemplate(invitation.designSlug) || getTemplate('emerald-royale');

  if (!template) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#FAF9F6]">
        <p className="text-sm text-content-muted">Template not found for design: {invitation.designSlug}</p>
      </div>
    );
  }

  const TemplateComponent = template.component;
  const templateData = buildTemplateData(invitation, template.code);
  const isPersonal = Boolean(invitation.personal);

  const rsvpProp =
    invitation.rsvpEnabled === false || !token
      ? undefined
      : {
          guestName: isPersonal ? invitation.guestLabel : undefined,
          initial: invitation.myRsvp || null,
          submit: (payload: {
            guestName: string;
            message?: string;
            attending: boolean;
            party?: { mode: 'none' | 'count' | 'family'; count?: number };
          }) => submitPublicRsvp(token, payload),
          isDemo: false,
        };

  return (
    <div className="w-full min-h-screen bg-canvas">
      <TemplateComponent
        data={templateData}
        language={invitation.language || 'en'}
        guestName={invitation.guestLabel}
        isCommonLink={!isPersonal}
        rsvp={rsvpProp}
      />
    </div>
  );
};
