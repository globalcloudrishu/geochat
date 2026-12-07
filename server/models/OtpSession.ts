import mongoose, { Schema, Document, Model, models, model } from 'mongoose';

export interface IOtpSession extends Document {
  _id: mongoose.Types.ObjectId;
  phoneNumber: string;
  codeHash: string;
  salt: string;
  attempts: number;
  expiresAt: Date;
  createdAt: Date;
}

const OtpSessionSchema = new Schema<IOtpSession>({
  phoneNumber: { type: String, required: true, index: true },
  codeHash: { type: String, required: true },
  salt: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now },
});

OtpSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OtpSessionModel: Model<IOtpSession> =
  (models.OtpSession as Model<IOtpSession>) || model<IOtpSession>('OtpSession', OtpSessionSchema);
