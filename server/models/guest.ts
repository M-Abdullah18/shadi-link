import mongoose, { Schema, Document, Types } from 'mongoose';
import { z } from 'zod';
import { stripControlChars } from '../invite.js';

export const MAX_GUESTS_PER_WEDDING = 500;

export interface IGuest extends Document {
  weddingId: Types.ObjectId;
  name: string;
  phone: string | null;
  version: number;
  tokenHash: string;
  revoked: boolean;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const GuestSchema = new Schema<IGuest>(
  {
    weddingId: {
      type: Schema.Types.ObjectId,
      ref: 'Wedding',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    phone: {
      type: String,
      default: null,
      trim: true,
    },
    version: {
      type: Number,
      default: 1,
    },
    tokenHash: {
      type: String,
      required: true,
      index: true,
    },
    revoked: {
      type: Boolean,
      default: false,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export const GuestModel =
  (mongoose.models.Guest as mongoose.Model<IGuest>) ||
  mongoose.model<IGuest>('Guest', GuestSchema);

/**
 * Normalizes optional Pakistan mobile phone numbers into `923XXXXXXXXX` format.
 * - Strips control characters, spaces, dashes, and a leading `+`.
 * - Turns `03XXXXXXXXX` into `923XXXXXXXXX`.
 * - Turns `3XXXXXXXXX` into `923XXXXXXXXX`.
 * - Accepts `92` followed by `3` and 9 digits (`^923\d{9}$`).
 * - Rejects anything else with a friendly error message.
 */
export function normalizePakistanPhone(
  input: unknown
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (input === undefined || input === null) {
    return { ok: true, value: null };
  }
  if (typeof input !== 'string') {
    return { ok: false, message: 'Phone number must be a string.' };
  }

  const stripped = stripControlChars(input).replace(/[\s-]+/g, '').replace(/^\+/, '');
  if (!stripped) {
    return { ok: true, value: null };
  }

  let normalized = stripped;
  if (/^03\d{9}$/.test(stripped)) {
    normalized = `92${stripped.slice(1)}`;
  } else if (/^3\d{9}$/.test(stripped)) {
    normalized = `92${stripped}`;
  }

  if (!/^923\d{9}$/.test(normalized)) {
    return {
      ok: false,
      message: 'Please enter a valid Pakistan mobile number (e.g. 03001234567 or 923001234567).',
    };
  }

  return { ok: true, value: normalized };
}

const GuestCreateBodySchema = z
  .object({
    name: z.string(),
    phone: z.union([z.string(), z.null()]).optional(),
  })
  .strict();

export function validateCreateGuestBody(
  body: unknown
): { ok: true; name: string; phone: string | null } | { ok: false; message: string } {
  const parsed = GuestCreateBodySchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      message: firstIssue?.message || 'Invalid guest details provided.',
    };
  }

  const cleanName = stripControlChars(parsed.data.name);
  if (!cleanName || cleanName.length > 80) {
    return {
      ok: false,
      message: 'Guest name must be between 1 and 80 characters.',
    };
  }

  const phoneResult = normalizePakistanPhone(parsed.data.phone);
  if (!phoneResult.ok) {
    return { ok: false, message: phoneResult.message };
  }

  return {
    ok: true,
    name: cleanName,
    phone: phoneResult.value,
  };
}
