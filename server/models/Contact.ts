import mongoose, { Schema, Document, Model, models, model } from 'mongoose';

export interface IContact extends Document {
  _id: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  contactUserId: mongoose.Types.ObjectId;
  customName: string;
  isBlocked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ContactSchema = new Schema<IContact>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    contactUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    customName: { type: String, required: true, trim: true, maxlength: 64 },
    isBlocked: { type: Boolean, default: false },
  },
  { timestamps: true }
);

ContactSchema.index({ ownerId: 1, contactUserId: 1 }, { unique: true });
ContactSchema.index({ ownerId: 1, isBlocked: 1 });
ContactSchema.index({ contactUserId: 1, ownerId: 1, isBlocked: 1 });

export const ContactModel: Model<IContact> =
  (models.Contact as Model<IContact>) || model<IContact>('Contact', ContactSchema);
