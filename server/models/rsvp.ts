import mongoose, { Schema, Document, Types } from 'mongoose';
import { z } from 'zod';
import { stripControlChars } from '../invite.js';

export type RsvpPartyMode = 'none' | 'count' | 'family';

export interface IRsvpParty {
  mode: RsvpPartyMode;
  count?: number;
}

export interface IRsvp extends Document {
  weddingId: Types.ObjectId;
  guestId: Types.ObjectId | null;
  guestName: string;
  message: string;
  attending: boolean;
  party: IRsvpParty;
  createdAt: Date;
  updatedAt: Date;
}

const RsvpPartySchema = new Schema<IRsvpParty>(
  {
    mode: {
      type: String,
      enum: ['none', 'count', 'family'],
      default: 'none',
    },
    count: {
      type: Number,
      min: 1,
      max: 20,
      required: false,
    },
  },
  { _id: false }
);

const RsvpSchema = new Schema<IRsvp>(
  {
    weddingId: {
      type: Schema.Types.ObjectId,
      ref: 'Wedding',
      required: true,
      index: true,
    },
    guestId: {
      type: Schema.Types.ObjectId,
      ref: 'Guest',
      default: null,
    },
    guestName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    message: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    attending: {
      type: Boolean,
      required: true,
    },
    party: {
      type: RsvpPartySchema,
      default: () => ({ mode: 'none' }),
    },
  },
  {
    timestamps: true,
  }
);

// Personal links have at most one RSVP per (weddingId, guestId)
RsvpSchema.index(
  { weddingId: 1, guestId: 1 },
  {
    unique: true,
    partialFilterExpression: { guestId: { $type: 'objectId' } },
  }
);

RsvpSchema.index({ weddingId: 1, createdAt: -1 });

export const RsvpModel =
  (mongoose.models.Rsvp as mongoose.Model<IRsvp>) ||
  mongoose.model<IRsvp>('Rsvp', RsvpSchema);

export const RsvpPartyZodSchema = z
  .object({
    mode: z.enum(['none', 'count', 'family']),
    count: z
      .number()
      .int('Party count must be a whole number')
      .min(1, 'Party count must be between 1 and 20')
      .max(20, 'Party count must be between 1 and 20')
      .optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.mode === 'count' && val.count === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['count'],
        message: 'Party count is required when mode is "count"',
      });
    }
    if (val.mode !== 'count' && val.count !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['count'],
        message: 'Party count is only allowed when mode is "count"',
      });
    }
  });

export const RsvpSubmitZodSchema = z
  .object({
    guestName: z.string().optional(),
    message: z.string().optional(),
    attending: z.boolean(),
    party: RsvpPartyZodSchema.optional(),
  })
  .strict();

export function validateRsvpSubmission(
  body: unknown,
  defaultGuestName: string | null
):
  | {
      ok: true;
      data: {
        guestName: string;
        message: string;
        attending: boolean;
        party: IRsvpParty;
      };
    }
  | { ok: false; message: string } {
  const parsed = RsvpSubmitZodSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      message: firstIssue?.message || 'Invalid RSVP data provided.',
    };
  }

  let cleanName = '';
  if (parsed.data.guestName !== undefined) {
    cleanName = stripControlChars(parsed.data.guestName);
    if (!cleanName || cleanName.length > 80) {
      return {
        ok: false,
        message: 'Guest name must be between 1 and 80 characters.',
      };
    }
  } else if (defaultGuestName) {
    cleanName = stripControlChars(defaultGuestName);
    if (!cleanName || cleanName.length > 80) {
      return {
        ok: false,
        message: 'Guest name must be between 1 and 80 characters.',
      };
    }
  } else {
    return {
      ok: false,
      message: 'Guest name is required.',
    };
  }

  const cleanMessage = parsed.data.message !== undefined ? stripControlChars(parsed.data.message) : '';
  if (cleanMessage.length > 300) {
    return {
      ok: false,
      message: 'Message cannot exceed 300 characters.',
    };
  }

  const party: IRsvpParty =
    parsed.data.party?.mode === 'count'
      ? { mode: 'count', count: parsed.data.party.count }
      : { mode: parsed.data.party?.mode || 'none' };

  return {
    ok: true,
    data: {
      guestName: cleanName,
      message: cleanMessage,
      attending: parsed.data.attending,
      party,
    },
  };
}
