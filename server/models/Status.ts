import mongoose, { Schema, Document, Model, models, model } from 'mongoose';
import type { StatusMediaType } from '../../shared/types';

export interface IStatusViewer {
  userId: mongoose.Types.ObjectId;
  viewedAt: Date;
}

export interface IStatus extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  type: StatusMediaType;
  content: string;
  mediaUrl: string | null;
  backgroundColor: string;
  isEncrypted: boolean;
  viewers: IStatusViewer[];
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const StatusViewerSchema = new Schema<IStatusViewer>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    viewedAt: { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const StatusSchema = new Schema<IStatus>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['text', 'image', 'video'], required: true },
    content: { type: String, default: '', trim: true, maxlength: 700 },
    mediaUrl: { type: String, default: null },
    backgroundColor: { type: String, default: '#075E54' },
    isEncrypted: { type: Boolean, default: true },
    viewers: { type: [StatusViewerSchema], default: [] },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

StatusSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
StatusSchema.index({ userId: 1, createdAt: -1 });

export const StatusModel: Model<IStatus> =
  (models.Status as Model<IStatus>) || model<IStatus>('Status', StatusSchema);
