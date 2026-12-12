import React from 'react';
import { SupportedLanguage } from '../src/config';

export interface EditableField {
  id: string;
  labelEn: string;
  labelUr: string;
  type: 'text' | 'textarea' | 'date' | 'time' | 'url';
  required?: boolean;
  placeholder?: string;
}

export interface TemplateEvent {
  id: string;
  name: string;
  nameUr?: string;
  date: string;
  dateUr?: string;
  time: string;
  timeUr?: string;
  venueName: string;
  venueNameUr?: string;
  venueAddress: string;
  venueAddressUr?: string;
  venueImageUrl?: string | null;
  city: string;
  cityUr?: string;
  googleMapsUrl?: string;
  dressCode?: string;
  dressCodeUr?: string;
  startsAt?: string | Date;
}

export interface TemplateWeddingData {
  id: string;
  designCode: string;
  designSlug: string;
  coupleNames: {
    groom: string;
    groomUr?: string;
    bride: string;
    brideUr?: string;
  };
  groomFatherName?: string;
  brideFatherName?: string;
  parentsNames?: {
    groomParents?: string;
    groomParentsUr?: string;
    brideParents?: string;
    brideParentsUr?: string;
  };
  weddingDate: string; // ISO date or formatted for countdown
  events: TemplateEvent[];
  schedule?: { title: string; time: string }[];
  musicUrl?: string | null;
  customMessage?: string;
  customMessageUr?: string;
}

export interface RsvpPartyPayload {
  mode: 'none' | 'count' | 'family';
  count?: number;
}

export interface RsvpInitialData {
  guestName: string;
  message?: string;
  attending: boolean;
  party?: RsvpPartyPayload;
}

export interface RsvpSubmitPayload {
  guestName: string;
  message?: string;
  attending: boolean;
  party?: RsvpPartyPayload;
}

export interface TemplateRsvpProp {
  guestName?: string;
  initial?: RsvpInitialData | null;
  submit: (payload: RsvpSubmitPayload) => Promise<{ ok: boolean; error?: string }>;
  isDemo?: boolean;
}

export interface TemplateComponentProps {
  data: TemplateWeddingData;
  language: SupportedLanguage;
  guestName?: string;
  isCommonLink?: boolean;
  rsvp?: TemplateRsvpProp;
}

export interface TemplateManifest {
  slug: string;
  name: string;
  nameUrdu: string;
  code: string;
  mood: {
    en: string;
    ur: string;
  };
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    background: string;
    text: string;
    previewColors: string[];
  };
  description: {
    en: string;
    ur: string;
  };
  supportedLanguages: SupportedLanguage[];
  editableFields: EditableField[];
  sampleData: TemplateWeddingData;
  component: React.ComponentType<TemplateComponentProps>;
  thumbnail: React.ComponentType<{ className?: string }>;
}
