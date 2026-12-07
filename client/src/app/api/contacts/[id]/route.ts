import { NextResponse } from 'next/server';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticateRequest } from '@server/middleware/auth';
import { ContactModel } from '@server/models/Contact';
import { UserModel } from '@server/models/User';
import { serializePublicUser } from '@server/services/userSerializer';
import { presenceStore } from '@server/services/presence';
import { LIMITS } from '@shared/constants';

const UpdateContactSchema = z.object({
  customName: z.string().trim().min(1).max(LIMITS.MAX_FULL_NAME_LENGTH).optional(),
  isBlocked: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'Invalid contact ID.' }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateContactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid update payload.' }, { status: 400 });
  }

  const contact = await ContactModel.findOne({ _id: id, ownerId: viewer._id });
  if (!contact) {
    return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
  }

  if (parsed.data.customName !== undefined) contact.customName = parsed.data.customName;
  if (parsed.data.isBlocked !== undefined) contact.isBlocked = parsed.data.isBlocked;
  await contact.save();

  const target = await UserModel.findById(contact.contactUserId);
  if (!target) {
    return NextResponse.json({ error: 'User not found.' }, { status: 404 });
  }
  const isOnline = await presenceStore.isOnline(target._id.toString());

  return NextResponse.json({
    contact: {
      id: contact._id.toString(),
      ownerId: contact.ownerId.toString(),
      contactUserId: target._id.toString(),
      customName: contact.customName,
      isBlocked: contact.isBlocked,
      user: serializePublicUser(target, {
        viewerHasContact: true,
        includePhone: true,
        isOnline,
        isBlocked: contact.isBlocked,
      }),
      createdAt: contact.createdAt.toISOString(),
    },
  });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'Invalid contact ID.' }, { status: 400 });
  }

  const deleted = await ContactModel.findOneAndDelete({ _id: id, ownerId: viewer._id });
  if (!deleted) {
    return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
