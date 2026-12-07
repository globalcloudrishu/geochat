import { NextResponse } from 'next/server';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authenticateRequest } from '@server/middleware/auth';
import { ContactModel } from '@server/models/Contact';
import { UserModel } from '@server/models/User';
import { normalizePhoneNumber } from '@server/auth/phone';
import { serializePublicUser } from '@server/services/userSerializer';
import { presenceStore } from '@server/services/presence';
import { LIMITS } from '@shared/constants';

const AddContactSchema = z.object({
  contactUserId: z.string().min(1),
  customName: z.string().trim().min(1).max(LIMITS.MAX_FULL_NAME_LENGTH),
});

const SyncContactsSchema = z.object({
  consent: z.literal(true),
  phoneNumbers: z.array(z.string().min(4).max(32)).max(100),
});

export async function GET(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get('page') || 1));
  const limit = Math.min(LIMITS.PAGE_SIZE_CONTACTS, Math.max(1, Number(url.searchParams.get('limit') || 50)));
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const includeBlocked = url.searchParams.get('includeBlocked') === 'true';

  const filter: Record<string, unknown> = { ownerId: viewer._id };
  if (!includeBlocked) {
    filter.isBlocked = false;
  }

  const contacts = await ContactModel.find(filter)
    .sort({ customName: 1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate('contactUserId');

  const populatedUsers = contacts
    .map((c) => {
      const target = c.contactUserId as unknown as InstanceType<typeof UserModel> | null;
      return { contact: c, target };
    })
    .filter((item): item is { contact: typeof contacts[number]; target: NonNullable<typeof item.target> } => Boolean(item.target));

  const onlineIds = await presenceStore.getOnlineUserIds(
    populatedUsers.map((i) => i.target._id.toString())
  );

  let results = populatedUsers.map(({ contact, target }) => {
    const idStr = target._id.toString();
    return {
      id: contact._id.toString(),
      ownerId: contact.ownerId.toString(),
      contactUserId: idStr,
      customName: contact.customName,
      isBlocked: contact.isBlocked,
      user: serializePublicUser(target, {
        viewerHasContact: true,
        includePhone: true,
        isOnline: onlineIds.has(idStr),
        isBlocked: contact.isBlocked,
      }),
      createdAt: contact.createdAt.toISOString(),
    };
  });

  if (q) {
    results = results.filter(
      (r) =>
        r.customName.toLowerCase().includes(q) ||
        r.user.username.toLowerCase().includes(q) ||
        (r.user.phoneNumber || '').includes(q)
    );
  }

  return NextResponse.json({ contacts: results, page, limit });
}

export async function POST(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);

  // Explicit permission-based contact sync
  if (body && Array.isArray(body.phoneNumbers)) {
    const syncParsed = SyncContactsSchema.safeParse(body);
    if (!syncParsed.success) {
      return NextResponse.json(
        { error: 'Explicit user consent and valid phone list required for contact sync.' },
        { status: 400 }
      );
    }

    const normalizedList = syncParsed.data.phoneNumbers
      .map((p) => normalizePhoneNumber(p, viewer.countryCode)?.phoneNumber)
      .filter((p): p is string => Boolean(p));

    if (normalizedList.length === 0) {
      return NextResponse.json({ matchedUsers: [] });
    }

    const matched = await UserModel.find({
      phoneNumber: { $in: normalizedList },
      _id: { $ne: viewer._id },
      isVerified: true,
      'privacySettings.discoverableByPhone': true,
    });

    const onlineIds = await presenceStore.getOnlineUserIds(matched.map((u) => u._id.toString()));
    return NextResponse.json({
      matchedUsers: matched.map((u) =>
        serializePublicUser(u, {
          viewerHasContact: false,
          includePhone: true,
          isOnline: onlineIds.has(u._id.toString()),
        })
      ),
    });
  }

  const parsed = AddContactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid contact payload.' },
      { status: 400 }
    );
  }

  if (!mongoose.Types.ObjectId.isValid(parsed.data.contactUserId)) {
    return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });
  }

  if (parsed.data.contactUserId === viewer._id.toString()) {
    return NextResponse.json({ error: 'You cannot add yourself as a contact.' }, { status: 400 });
  }

  const targetUser = await UserModel.findById(parsed.data.contactUserId);
  if (!targetUser || !targetUser.isVerified) {
    return NextResponse.json({ error: 'User not found.' }, { status: 404 });
  }

  const contact = await ContactModel.findOneAndUpdate(
    { ownerId: viewer._id, contactUserId: targetUser._id },
    { $set: { customName: parsed.data.customName } },
    { upsert: true, new: true }
  );

  const isOnline = await presenceStore.isOnline(targetUser._id.toString());

  return NextResponse.json(
    {
      contact: {
        id: contact._id.toString(),
        ownerId: contact.ownerId.toString(),
        contactUserId: targetUser._id.toString(),
        customName: contact.customName,
        isBlocked: contact.isBlocked,
        user: serializePublicUser(targetUser, {
          viewerHasContact: true,
          includePhone: true,
          isOnline,
          isBlocked: contact.isBlocked,
        }),
        createdAt: contact.createdAt.toISOString(),
      },
    },
    { status: 201 }
  );
}
