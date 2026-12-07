import mongoose, { Schema, Document, Model, models, model } from 'mongoose';
import type { AttachmentDTO, DeliveryStatus, EncryptionMetaDTO, MessageType } from '../../shared/types';

export interface IMessageReply {
  id: mongoose.Types.ObjectId;
  senderId: mongoose.Types.ObjectId;
  senderName: string;
  content: string;
  messageType: MessageType;
}

export interface IMessage extends Document {
  _id: mongoose.Types.ObjectId;
  conversationId: mongoose.Types.ObjectId;
  senderId: mongoose.Types.ObjectId;
  messageType: MessageType;
  content: string;
  isEncrypted: boolean;
  encryptionMeta: EncryptionMetaDTO | null;
  attachments: AttachmentDTO[];
  replyTo: IMessageReply | null;
  deliveryStatus: DeliveryStatus;
  deliveredTo: mongoose.Types.ObjectId[];
  readBy: mongoose.Types.ObjectId[];
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AttachmentSchema = new Schema<AttachmentDTO>(
  {
    id: { type: String, required: true },
    url: { type: String, required: true },
    name: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    kind: { type: String, enum: ['image', 'file', 'audio', 'video'], required: true },
  },
  { _id: false }
);

const ReplySchema = new Schema<IMessageReply>(
  {
    id: { type: Schema.Types.ObjectId, required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true },
    content: { type: String, required: true },
    messageType: { type: String, enum: ['text', 'image', 'file', 'system', 'call'], required: true },
  },
  { _id: false }
);

const EncryptionMetaSchema = new Schema<EncryptionMetaDTO>(
  {
    iv: { type: String, required: true },
    senderPublicKey: { type: String, required: true },
    recipientPublicKey: { type: String },
    version: { type: String, required: true },
  },
  { _id: false }
);

const MessageSchema = new Schema<IMessage>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    messageType: {
      type: String,
      enum: ['text', 'image', 'file', 'system', 'call'],
      default: 'text',
    },
    content: { type: String, default: '', maxlength: 8000 },
    isEncrypted: { type: Boolean, default: false },
    encryptionMeta: { type: EncryptionMetaSchema, default: null },
    attachments: { type: [AttachmentSchema], default: [] },
    replyTo: { type: ReplySchema, default: null },
    deliveryStatus: { type: String, enum: ['sent', 'delivered', 'read'], default: 'sent' },
    deliveredTo: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    readBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    isDeleted: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

MessageSchema.index({ conversationId: 1, createdAt: -1 });
MessageSchema.index({ conversationId: 1, readBy: 1 });

export const MessageModel: Model<IMessage> =
  (models.Message as Model<IMessage>) || model<IMessage>('Message', MessageSchema);
