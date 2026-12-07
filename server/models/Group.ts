import mongoose, { Schema, Document, Model, models, model } from 'mongoose';

export interface IGroup extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description: string;
  image: string | null;
  createdBy: mongoose.Types.ObjectId;
  members: mongoose.Types.ObjectId[];
  admins: mongoose.Types.ObjectId[];
  conversationId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const GroupSchema = new Schema<IGroup>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', trim: true, maxlength: 280 },
    image: { type: String, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    members: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
    admins: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
  },
  { timestamps: true }
);

GroupSchema.index({ members: 1 });
GroupSchema.index({ conversationId: 1 }, { unique: true });

export const GroupModel: Model<IGroup> =
  (models.Group as Model<IGroup>) || model<IGroup>('Group', GroupSchema);
