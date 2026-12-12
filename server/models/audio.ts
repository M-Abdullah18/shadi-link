import mongoose, { Schema, Document } from 'mongoose';

export interface IAudio extends Document {
  weddingId: mongoose.Types.ObjectId;
  data: Buffer;
  contentType: 'audio/mpeg';
  size: number;
  originalName: string;
  createdAt: Date;
}

const AudioSchema = new Schema<IAudio>(
  {
    weddingId: {
      type: Schema.Types.ObjectId,
      ref: 'Wedding',
      required: true,
      index: true,
    },
    data: {
      type: Buffer,
      required: true,
    },
    contentType: {
      type: String,
      required: true,
      enum: ['audio/mpeg'],
      default: 'audio/mpeg',
    },
    size: {
      type: Number,
      required: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      default: 'music.mp3',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

export const AudioModel =
  (mongoose.models.Audio as mongoose.Model<IAudio>) ||
  mongoose.model<IAudio>('Audio', AudioSchema);
