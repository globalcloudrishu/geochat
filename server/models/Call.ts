import mongoose, { Schema, Document, Model, models, model } from 'mongoose';
import type { CallMode, CallStatus, CallType } from '../../shared/types';

export interface ICall extends Document {
  _id: mongoose.Types.ObjectId;
  callerId: mongoose.Types.ObjectId;
  participants: mongoose.Types.ObjectId[];
  conversationId: mongoose.Types.ObjectId | null;
  callType: CallType;
  callMode: CallMode;
  roomId: string;
  startedAt: Date;
  answeredAt: Date | null;
  endedAt: Date | null;
  duration: number;
  status: CallStatus;
  createdAt: Date;
  updatedAt: Date;
}

const CallSchema = new Schema<ICall>(
  {
    callerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    participants: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', default: null },
    callType: { type: String, enum: ['audio', 'video'], required: true },
    callMode: { type: String, enum: ['private', 'group'], required: true },
    roomId: { type: String, required: true },
    startedAt: { type: Date, default: Date.now },
    answeredAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    duration: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['ringing', 'active', 'ended', 'missed', 'rejected', 'busy'],
      default: 'ringing',
    },
  },
  { timestamps: true }
);

CallSchema.index({ participants: 1, startedAt: -1 });
CallSchema.index({ callerId: 1, startedAt: -1 });
CallSchema.index({ roomId: 1 });

export const CallModel: Model<ICall> =
  (models.Call as Model<ICall>) || model<ICall>('Call', CallSchema);
