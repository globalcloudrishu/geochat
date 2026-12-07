import type { PublicUserDTO, UserDTO } from '../../shared/types';
import type { IUser } from '../models/User';

export function serializeSelfUser(user: IUser, isOnline = false): UserDTO {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    username: user.username,
    phoneNumber: user.phoneNumber,
    countryCode: user.countryCode,
    profilePicture: user.profilePicture,
    about: user.about,
    isVerified: user.isVerified,
    e2eePublicKey: user.e2eePublicKey ?? null,
    privacySettings: {
      discoverableByPhone: user.privacySettings?.discoverableByPhone ?? true,
      showLastSeen: user.privacySettings?.showLastSeen ?? 'everyone',
      showProfilePhoto: user.privacySettings?.showProfilePhoto ?? 'everyone',
      showAbout: user.privacySettings?.showAbout ?? 'everyone',
      showStatus: user.privacySettings?.showStatus ?? 'everyone',
      readReceipts: user.privacySettings?.readReceipts ?? true,
      e2eeEnabled: user.privacySettings?.e2eeEnabled ?? true,
    },
    lastSeen: user.lastSeen ? user.lastSeen.toISOString() : null,
    isOnline,
    createdAt: user.createdAt.toISOString(),
  };
}

export function serializePublicUser(
  user: IUser,
  options: {
    viewerHasContact?: boolean;
    includePhone?: boolean;
    isOnline?: boolean;
    isBlocked?: boolean;
  } = {}
): PublicUserDTO {
  const { viewerHasContact = false, includePhone = false, isOnline = false, isBlocked = false } = options;

  const showPhoto =
    !isBlocked &&
    (user.privacySettings?.showProfilePhoto === 'everyone' ||
      (user.privacySettings?.showProfilePhoto === 'contacts' && viewerHasContact));

  const showLastSeen =
    !isBlocked &&
    (user.privacySettings?.showLastSeen === 'everyone' ||
      (user.privacySettings?.showLastSeen === 'contacts' && viewerHasContact));

  const aboutSetting = user.privacySettings?.showAbout ?? 'everyone';
  const showAbout =
    !isBlocked &&
    (aboutSetting === 'everyone' || (aboutSetting === 'contacts' && viewerHasContact));

  return {
    id: user._id.toString(),
    fullName: user.fullName,
    username: user.username,
    ...(includePhone ? { phoneNumber: user.phoneNumber } : {}),
    profilePicture: showPhoto ? user.profilePicture : null,
    about: showAbout ? user.about : '',
    e2eePublicKey: isBlocked ? null : (user.e2eePublicKey ?? null),
    lastSeen: showLastSeen && user.lastSeen ? user.lastSeen.toISOString() : null,
    isOnline: isBlocked ? false : isOnline,
  };
}
