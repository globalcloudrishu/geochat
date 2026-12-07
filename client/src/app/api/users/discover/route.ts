import { NextResponse } from 'next/server';
import { authenticateRequest } from '@server/middleware/auth';
import { normalizePhoneNumber } from '@server/auth/phone';
import { checkRateLimit } from '@server/middleware/rateLimit';
import { UserModel } from '@server/models/User';
import { ContactModel } from '@server/models/Contact';
import { serializePublicUser } from '@server/services/userSerializer';
import { presenceStore } from '@server/services/presence';

export async function GET(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rate = checkRateLimit(`discover:${viewer._id.toString()}`, 30, 5 * 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many directory lookups. Please wait a moment.' },
      { status: 429 }
    );
  }

  const url = new URL(req.url);
  const query = (url.searchParams.get('q') || '').trim();
  const mode = url.searchParams.get('mode') || 'auto';
  const countryCode = url.searchParams.get('countryCode') || viewer.countryCode;

  if (!query || query.length < 3) {
    return NextResponse.json({ users: [] });
  }

  const isPhoneSearch = mode === 'phone' || (mode === 'auto' && /^[\d+\s()-]{6,}$/.test(query));

  if (isPhoneSearch) {
    const normalized = normalizePhoneNumber(query, countryCode);
    if (!normalized) {
      return NextResponse.json({ users: [] });
    }

    const found = await UserModel.findOne({
      phoneNumber: normalized.phoneNumber,
      _id: { $ne: viewer._id },
      isVerified: true,
      'privacySettings.discoverableByPhone': true,
    });

    if (!found) {
      return NextResponse.json({ users: [] });
    }

    const blocked = await ContactModel.findOne({
      isBlocked: true,
      $or: [
        { ownerId: viewer._id, contactUserId: found._id },
        { ownerId: found._id, contactUserId: viewer._id },
      ],
    }).lean();

    if (blocked) {
      return NextResponse.json({ users: [] });
    }

    const hasContact = Boolean(
      await ContactModel.exists({ ownerId: viewer._id, contactUserId: found._id })
    );
    const isOnline = await presenceStore.isOnline(found._id.toString());

    return NextResponse.json({
      users: [
        serializePublicUser(found, {
          viewerHasContact: hasContact,
          includePhone: true, // Exact phone search already knows this phone number
          isOnline,
        }),
      ],
    });
  }

  // Username discovery (never expose phoneNumber unless already in contacts)
  const cleanUsername = query.replace(/^@/, '').toLowerCase();
  if (!/^[a-z0-9_.]{3,28}$/.test(cleanUsername)) {
    return NextResponse.json({ users: [] });
  }

  const escaped = cleanUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const candidates = await UserModel.find({
    username: { $regex: `^${escaped}` },
    _id: { $ne: viewer._id },
    isVerified: true,
  }).limit(8);

  if (candidates.length === 0) {
    return NextResponse.json({ users: [] });
  }

  const candidateIds = candidates.map((u) => u._id);
  const [viewerContacts, blockedRelations] = await Promise.all([
    ContactModel.find({ ownerId: viewer._id, contactUserId: { $in: candidateIds } }).lean(),
    ContactModel.find({
      isBlocked: true,
      $or: [
        { ownerId: viewer._id, contactUserId: { $in: candidateIds } },
        { ownerId: { $in: candidateIds }, contactUserId: viewer._id },
      ],
    }).lean(),
  ]);

  const contactSet = new Set(viewerContacts.map((c) => c.contactUserId.toString()));
  const blockedSet = new Set<string>();
  for (const b of blockedRelations) {
    blockedSet.add(b.ownerId.toString());
    blockedSet.add(b.contactUserId.toString());
  }

  const onlineIds = await presenceStore.getOnlineUserIds(
    candidates.map((c) => c._id.toString())
  );

  const users = candidates
    .filter((u) => !blockedSet.has(u._id.toString()))
    .map((u) => {
      const idStr = u._id.toString();
      const isContact = contactSet.has(idStr);
      return serializePublicUser(u, {
        viewerHasContact: isContact,
        includePhone: isContact,
        isOnline: onlineIds.has(idStr),
      });
    });

  return NextResponse.json({ users });
}
