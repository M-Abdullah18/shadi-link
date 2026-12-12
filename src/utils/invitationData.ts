import { PublicInvitationData } from '../api/invites';
import { TemplateWeddingData, TemplateEvent } from '../../templates/types';
import { formatParentNames, formatEventTypeName } from './formatters';

export function formatScheduleTime(time24: string): string {
  if (!time24) return '';
  const match = time24.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return time24;
  let hours = parseInt(match[1], 10);
  const minutes = match[2];
  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  const hoursStr = String(hours).padStart(2, '0');
  return `${hoursStr}:${minutes} ${period}`;
}

export function buildTemplateData(invitation: PublicInvitationData, designCode = 'SL-TEMPLATE'): TemplateWeddingData {
  const rawEvents = [...(invitation.events || [])];

  // Sort events chronologically by startsAt
  rawEvents.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());

  const mappedEvents: TemplateEvent[] = rawEvents.map((e, index) => {
    const startsAtDate = new Date(e.startsAt);

    const dateEn = new Intl.DateTimeFormat('en-PK', {
      timeZone: 'Asia/Karachi',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(startsAtDate);

    const timeEn =
      new Intl.DateTimeFormat('en-PK', {
        timeZone: 'Asia/Karachi',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }).format(startsAtDate) + ' PKT';

    const dateUr = new Intl.DateTimeFormat('ur-PK', {
      timeZone: 'Asia/Karachi',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(startsAtDate);

    const timeUr = new Intl.DateTimeFormat('ur-PK', {
      timeZone: 'Asia/Karachi',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(startsAtDate);

    return {
      id: `evt-${index}`,
      name: formatEventTypeName(e.type, 'en'),
      nameUr: formatEventTypeName(e.type, 'ur'),
      date: dateEn,
      dateUr,
      time: timeEn,
      timeUr,
      venueName: e.venueName,
      venueNameUr: e.venueName,
      venueAddress: e.venueAddress || '',
      venueAddressUr: e.venueAddress || '',
      venueImageUrl: e.venueImageUrl || null,
      city: 'Pakistan',
      cityUr: 'پاکستان',
      googleMapsUrl: e.mapUrl,
      startsAt: e.startsAt,
    };
  });

  const earliestEventStartsAt = mappedEvents[0]?.startsAt || new Date().toISOString();

  const sortedSchedule = [...(invitation.schedule || [])]
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''))
    .map((item) => ({
      title: item.title,
      time: formatScheduleTime(item.time),
    }));

  return {
    id: 'public-invitation',
    designCode,
    designSlug: invitation.designSlug,
    coupleNames: {
      groom: invitation.groomName,
      groomUr: invitation.groomName,
      bride: invitation.brideName,
      brideUr: invitation.brideName,
    },
    groomFatherName: invitation.groomFatherName,
    brideFatherName: invitation.brideFatherName,
    parentsNames: {
      groomParents: formatParentNames(invitation.groomFatherName, 'en'),
      groomParentsUr: formatParentNames(invitation.groomFatherName, 'ur'),
      brideParents: formatParentNames(invitation.brideFatherName, 'en'),
      brideParentsUr: formatParentNames(invitation.brideFatherName, 'ur'),
    },
    weddingDate: String(earliestEventStartsAt),
    events: mappedEvents,
    schedule: sortedSchedule,
    musicUrl: invitation.musicUrl || null,
    customMessage: 'Together with their families, request the honor of your presence.',
    customMessageUr: 'ہم اپنے اہل خانہ کے ہمراہ آپ کو شادی کی پرمسرت تقریب میں شرکت کی دلی دعوت دیتے ہیں۔',
  };
}
