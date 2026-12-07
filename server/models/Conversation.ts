import mongoose, { Schema, Document, Model, models, model } from 'mongoose';
import type { ConversationType } from '../../shared/types';

export interface IConversation extends Document {
  _id: mongoose.Types.ObjectId;
  type: ConversationType;
  participants: mongoose.Types.ObjectId[];
  groupId: mongoose.Types.ObjectId | null;
  groupName: string | null;
  groupImage: string | null;
  lastMessage: mongoose.Types.ObjectId | null;
  lastMessageAt: Date;
  privateKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ConversationSchema = new Schema<IConversation>(
  {
    type: { type: String, enum: ['private', 'group'], required: true },
    participants: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', default: null },
    groupName: { type: String, default: null, trim: true },
    groupImage: { type: String, default: null },
    lastMessage: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
    lastMessageAt: { type: Date, default: Date.now },
    privateKey: { type: String },
  },
  { timestamps: true }
);

ConversationSchema.index({ participants: 1, lastMessageAt: -1 });
ConversationSchema.index({ privateKey: 1 }, { unique: true, sparse: true });

export const ConversationModel: Model<IConversation> =
  (models.Conversation as Model<IConversation>) ||
  model<IConversation>('Conversation', ConversationSchema);
