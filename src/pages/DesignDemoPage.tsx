import React, { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MessageCircle, ArrowLeft } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { buildWhatsAppInquiryUrl } from '../config';
import { getTemplate } from '../../templates';
import { NotFoundPage } from './NotFoundPage';

export const DesignDemoPage: React.FC = () => {
  const { designSlug } = useParams<{ designSlug: string }>();
  const navigate = useNavigate();
  const { isUrdu, language } = useLanguage();

  const template = getTemplate(designSlug || '');
  const displayName = template ? (isUrdu ? template.nameUrdu : template.name) : '';

  useEffect(() => {
    const originalTitle = document.title;
    let metaRobots = document.querySelector('meta[name="robots"]');
    const originalRobotsContent = metaRobots ? metaRobots.getAttribute('content') : null;
    const createdMeta = !metaRobots;

    if (!metaRobots) {
      metaRobots = document.createElement('meta');
      metaRobots.setAttribute('name', 'robots');
      metaRobots.setAttribute('content', 'noindex');
      document.head.appendChild(metaRobots);
    } else {
      metaRobots.setAttribute('content', 'noindex');
    }

    if (template && displayName) {
      document.title = `${displayName} | Demo`;
    }

    return () => {
      document.title = originalTitle;
      if (createdMeta) {
        if (metaRobots && metaRobots.parentNode) {
          metaRobots.parentNode.removeChild(metaRobots);
        }
      } else if (metaRobots) {
        if (originalRobotsContent !== null) {
          metaRobots.setAttribute('content', originalRobotsContent);
        } else {
          metaRobots.removeAttribute('content');
        }
      }
    };
  }, [template, displayName]);

  // If slug is not in template registry, render 404 page
  if (!template) {
    return <NotFoundPage />;
  }

  const TemplateComponent = template.component;

  const whatsappUrl = buildWhatsAppInquiryUrl({
    designName: displayName,
    designCode: template.code,
    language,
    demoUrl: window.location.href,
  });

  const handleBack = () => {
    const idx =
      window.history.state && typeof window.history.state.idx === 'number'
        ? window.history.state.idx
        : 0;
    if (idx > 0) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  return (
    <div
      className="relative w-full min-h-screen bg-canvas"
      style={{ '--ev-nav-left-inset': '56px' } as React.CSSProperties}
    >
      {/* Fixed Top-Left Back Button */}
      <button
        type="button"
        onClick={handleBack}
        aria-label={isUrdu ? 'واپس' : 'Back'}
        title={isUrdu ? 'واپس' : 'Back'}
        style={{
          top: 'max(12px, env(safe-area-inset-top))',
          left: 'max(12px, env(safe-area-inset-left))',
        }}
        className="fixed z-[10000] w-11 h-11 rounded-full bg-black/55 hover:bg-black/75 text-white backdrop-blur-md border border-white/20 shadow-lg flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>

      {/* Full-Screen Standalone Template */}
      <div className="w-full min-h-screen">
        <TemplateComponent
          data={template.sampleData}
          language={language}
          guestName={isUrdu ? 'جناب طارق عزیز اور فیملی' : 'Mr. Tariq Aziz & Family'}
          isCommonLink={false}
          rsvp={{
            guestName: isUrdu ? 'جناب طارق عزیز اور فیملی' : 'Mr. Tariq Aziz & Family',
            initial: null,
            isDemo: true,
            submit: async () => ({ ok: true }),
          }}
        />
      </div>

      {/* Single Floating Circular WhatsApp Order Button (bottom-right) */}
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noreferrer"
        aria-label="Order this design on WhatsApp"
        title="Order this design on WhatsApp"
        style={{
          bottom: 'max(16px, env(safe-area-inset-bottom))',
          right: 'max(16px, env(safe-area-inset-right))',
        }}
        className="fixed z-[10000] w-12 h-12 rounded-full bg-[#15803D] hover:bg-[#166534] text-white border border-white/25 shadow-lg flex items-center justify-center transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <MessageCircle className="w-5 h-5" />
      </a>
    </div>
  );
};
