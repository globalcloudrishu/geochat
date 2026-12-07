import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest } from '@server/middleware/auth';
import { UserModel } from '@server/models/User';
import { serializeSelfUser } from '@server/services/userSerializer';
import { presenceStore } from '@server/services/presence';
import { LIMITS } from '@shared/constants';

const UpdateMeSchema = z.object({
  fullName: z.string().trim().min(2).max(LIMITS.MAX_FULL_NAME_LENGTH).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(LIMITS.MIN_USERNAME_LENGTH)
    .max(LIMITS.MAX_USERNAME_LENGTH)
    .regex(/^[a-z0-9_.]+$/)
    .optional(),
  about: z.string().trim().max(LIMITS.MAX_ABOUT_LENGTH).optional(),
  profilePicture: z.string().max(500).nullable().optional(),
  e2eePublicKey: z.string().max(2000).nullable().optional(),
  privacySettings: z
    .object({
      discoverableByPhone: z.boolean().optional(),
      showLastSeen: z.enum(['everyone', 'contacts', 'nobody']).optional(),
      showProfilePhoto: z.enum(['everyone', 'contacts', 'nobody']).optional(),
      showAbout: z.enum(['everyone', 'contacts', 'nobody']).optional(),
      showStatus: z.enum(['everyone', 'contacts', 'nobody']).optional(),
      readReceipts: z.boolean().optional(),
      e2eeEnabled: z.boolean().optional(),
    })
    .optional(),
});

export async function PATCH(req: Request) {
  const user = await authenticateRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = UpdateMeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid profile update.' },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (data.username && data.username !== user.username) {
    const taken = await UserModel.findOne({ username: data.username, _id: { $ne: user._id } });
    if (taken) {
      return NextResponse.json({ error: 'Username is already taken.' }, { status: 409 });
    }
    user.username = data.username;
  }

  if (data.fullName !== undefined) user.fullName = data.fullName;
  if (data.about !== undefined) user.about = data.about;
  if (data.profilePicture !== undefined) user.profilePicture = data.profilePicture;
  if (data.e2eePublicKey !== undefined) user.e2eePublicKey = data.e2eePublicKey;
  if (data.privacySettings) {
    user.privacySettings = {
      discoverableByPhone:
        data.privacySettings.discoverableByPhone ??
        user.privacySettings?.discoverableByPhone ??
        true,
      showLastSeen:
        data.privacySettings.showLastSeen ?? user.privacySettings?.showLastSeen ?? 'everyone',
      showProfilePhoto:
        data.privacySettings.showProfilePhoto ??
        user.privacySettings?.showProfilePhoto ??
        'everyone',
      showAbout: data.privacySettings.showAbout ?? user.privacySettings?.showAbout ?? 'everyone',
      showStatus: data.privacySettings.showStatus ?? user.privacySettings?.showStatus ?? 'everyone',
      readReceipts:
        data.privacySettings.readReceipts ?? user.privacySettings?.readReceipts ?? true,
      e2eeEnabled:
        data.privacySettings.e2eeEnabled ?? user.privacySettings?.e2eeEnabled ?? true,
    };
    user.markModified('privacySettings');
  }

  await user.save();
  const isOnline = await presenceStore.isOnline(user._id.toString());
  return NextResponse.json({ user: serializeSelfUser(user, isOnline) });
}
