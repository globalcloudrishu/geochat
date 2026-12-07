import mongoose, { Schema, Document, Model, models, model } from 'mongoose';
import type { PrivacySettings } from '../../shared/types';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  fullName: string;
  username: string;
  phoneNumber: string;
  countryCode: string;
  profilePicture: string | null;
  about: string;
  isVerified: boolean;
  e2eePublicKey: string | null;
  privacySettings: PrivacySettings;
  lastSeen: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PrivacySettingsSchema = new Schema<PrivacySettings>(
  {
    discoverableByPhone: { type: Boolean, default: true },
    showLastSeen: { type: String, enum: ['everyone', 'contacts', 'nobody'], default: 'everyone' },
    showProfilePhoto: { type: String, enum: ['everyone', 'contacts', 'nobody'], default: 'everyone' },
    showAbout: { type: String, enum: ['everyone', 'contacts', 'nobody'], default: 'everyone' },
    showStatus: { type: String, enum: ['everyone', 'contacts', 'nobody'], default: 'everyone' },
    readReceipts: { type: Boolean, default: true },
    e2eeEnabled: { type: Boolean, default: true },
  },
  { _id: false }
);

const UserSchema = new Schema<IUser>(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 64 },
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 28,
      match: /^[a-z0-9_.]+$/,
    },
    phoneNumber: { type: String, required: true, unique: true, trim: true },
    countryCode: { type: String, required: true, uppercase: true, trim: true, default: 'US' },
    profilePicture: { type: String, default: null },
    about: { type: String, default: 'Available', maxlength: 160, trim: true },
    isVerified: { type: Boolean, default: false },
    e2eePublicKey: { type: String, default: null },
    privacySettings: { type: PrivacySettingsSchema, default: () => ({}) },
    lastSeen: { type: Date, default: null },
  },
  { timestamps: true }
);

export const UserModel: Model<IUser> = (models.User as Model<IUser>) || model<IUser>('User', UserSchema);
