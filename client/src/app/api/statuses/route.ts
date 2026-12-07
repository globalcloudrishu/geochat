import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateRequest } from '@server/middleware/auth';
import { ContactModel } from '@server/models/Contact';
import { ConversationModel } from '@server/models/Conversation';
import { StatusModel } from '@server/models/Status';
import { UserModel, type IUser } from '@server/models/User';
import { presenceStore } from '@server/services/presence';
import { serializePublicUser } from '@server/services/userSerializer';
import type { ContactStatusGroupDTO, StatusItemDTO } from '@shared/types';

const STATUS_TTL_MS = 24 * 60 * 60 * 1000;

const CreateStatusSchema = z
  .object({
    type: z.enum(['text', 'image', 'video']),
    content: z.string().trim().max(700).optional().default(''),
    mediaUrl: z.string().trim().max(500).nullable().optional().default(null),
    backgroundColor: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional()
      .default('#075E54'),
    isEncrypted: z.boolean().optional().default(true),
  })
  .refine(
    (data) =>
      (data.type === 'text' && data.content.length > 0) ||
      ((data.type === 'image' || data.type === 'video') && Boolean(data.mediaUrl)),
    { message: 'Provide status text or upload a photo/video.' }
  );

function serializeStatusItem(
  doc: InstanceType<typeof StatusModel>,
  viewerId: string,
  userMap: Map<string, IUser>,
  onlineIds: Set<string>,
  viewerContactSet: Set<string>,
  includeViewers: boolean
): StatusItemDTO {
  const viewedByMe = doc.viewers.some((v) => v.userId.toString() === viewerId);
  const viewers = includeViewers
    ? doc.viewers
        .map((v) => {
          const vid = v.userId.toString();
          const u = userMap.get(vid);
          if (!u) return null;
          return {
            user: serializePublicUser(u, {
              viewerHasContact: viewerContactSet.has(vid),
              isOnline: onlineIds.has(vid),
            }),
            viewedAt: v.viewedAt.toISOString(),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .reverse()
    : [];

  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    type: doc.type,
    content: doc.content,
    mediaUrl: doc.mediaUrl,
    backgroundColor: doc.backgroundColor,
    isEncrypted: doc.isEncrypted ?? true,
    viewers,
    viewCount: doc.viewers.length,
    viewedByMe,
    expiresAt: doc.expiresAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function GET(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const viewerId = viewer._id.toString();
  const now = new Date();

  const [viewerContacts, viewerConvs, reverseBlocked] = await Promise.all([
    ContactModel.find({ ownerId: viewer._id }).lean(),
    ConversationModel.find({ participants: viewer._id, type: 'private' })
      .select('participants')
      .lean(),
    ContactModel.find({ contactUserId: viewer._id, isBlocked: true }).select('ownerId').lean(),
  ]);

  const blockedSet = new Set<string>();
  const viewerContactSet = new Set<string>();
  const customNameMap = new Map<string, string>();
  const candidateIdSet = new Set<string>();

  for (const c of viewerContacts) {
    const cid = c.contactUserId.toString();
    if (c.isBlocked) {
      blockedSet.add(cid);
    } else {
      viewerContactSet.add(cid);
      customNameMap.set(cid, c.customName);
      candidateIdSet.add(cid);
    }
  }
  for (const rb of reverseBlocked) {
    blockedSet.add(rb.ownerId.toString());
  }
  for (const conv of viewerConvs) {
    for (const pid of conv.participants) {
      const idStr = pid.toString();
      if (idStr !== viewerId && !blockedSet.has(idStr)) {
        candidateIdSet.add(idStr);
      }
    }
  }

  const candidateIds = Array.from(candidateIdSet);
  const [myStatusDocs, peerStatusDocs, posterContactsViewer] = await Promise.all([
    StatusModel.find({ userId: viewer._id, expiresAt: { $gt: now } }).sort({ createdAt: 1 }),
    candidateIds.length > 0
      ? StatusModel.find({ userId: { $in: candidateIds }, expiresAt: { $gt: now } }).sort({
          createdAt: 1,
        })
      : Promise.resolve([]),
    candidateIds.length > 0
      ? ContactModel.find({
          ownerId: { $in: candidateIds },
          contactUserId: viewer._id,
          isBlocked: false,
        })
          .select('ownerId')
          .lean()
      : Promise.resolve([]),
  ]);

  const posterHasViewerSet = new Set(posterContactsViewer.map((c) => c.ownerId.toString()));

  // Collect all user IDs needed for serialization (posters + viewers of my statuses)
  const userIdsNeeded = new Set<string>();
  for (const s of peerStatusDocs) userIdsNeeded.add(s.userId.toString());
  for (const s of myStatusDocs) {
    for (const v of s.viewers) userIdsNeeded.add(v.userId.toString());
  }

  const users =
    userIdsNeeded.size > 0
      ? await UserModel.find({ _id: { $in: Array.from(userIdsNeeded) } })
      : [];
  const userMap = new Map<string, IUser>(users.map((u) => [u._id.toString(), u]));
  const onlineIds = await presenceStore.getOnlineUserIds(Array.from(userIdsNeeded));

  const myStatuses: StatusItemDTO[] = myStatusDocs.map((doc) =>
    serializeStatusItem(doc, viewerId, userMap, onlineIds, viewerContactSet, true)
  );

  // Group peer statuses by poster, respecting privacySettings.showStatus
  const grouped = new Map<string, StatusItemDTO[]>();
  for (const doc of peerStatusDocs) {
    const posterId = doc.userId.toString();
    const poster = userMap.get(posterId);
    if (!poster) continue;

    const statusPrivacy = poster.privacySettings?.showStatus ?? 'everyone';
    if (statusPrivacy === 'nobody') continue;
    if (statusPrivacy === 'contacts' && !posterHasViewerSet.has(posterId)) continue;

    const item = serializeStatusItem(doc, viewerId, userMap, onlineIds, viewerContactSet, false);
    const arr = grouped.get(posterId) ?? [];
    arr.push(item);
    grouped.set(posterId, arr);
  }

  const contactStatuses: ContactStatusGroupDTO[] = [];
  for (const [posterId, statuses] of grouped.entries()) {
    const poster = userMap.get(posterId);
    if (!poster || statuses.length === 0) continue;

    const pub = serializePublicUser(poster, {
      viewerHasContact: viewerContactSet.has(posterId),
      includePhone: viewerContactSet.has(posterId),
      isOnline: onlineIds.has(posterId),
    });
    const customName = customNameMap.get(posterId);
    if (customName) pub.fullName = customName;

    contactStatuses.push({
      user: pub,
      statuses,
      hasUnviewed: statuses.some((s) => !s.viewedByMe),
      latestAt: statuses[statuses.length - 1].createdAt,
    });
  }

  contactStatuses.sort((a, b) => {
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
    return new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime();
  });

  return NextResponse.json({ myStatuses, contactStatuses });
}

export async function POST(req: Request) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid status payload.' },
      { status: 400 }
    );
  }

  const expiresAt = new Date(Date.now() + STATUS_TTL_MS);
  const created = await StatusModel.create({
    userId: viewer._id,
    type: parsed.data.type,
    content: parsed.data.content,
    mediaUrl: parsed.data.type === 'image' || parsed.data.type === 'video' ? parsed.data.mediaUrl : null,
    backgroundColor: parsed.data.backgroundColor,
    isEncrypted: parsed.data.isEncrypted ?? (viewer.privacySettings?.e2eeEnabled ?? true),
    expiresAt,
  });

  return NextResponse.json(
    {
      status: {
        id: created._id.toString(),
        userId: viewer._id.toString(),
        type: created.type,
        content: created.content,
        mediaUrl: created.mediaUrl,
        backgroundColor: created.backgroundColor,
        isEncrypted: created.isEncrypted,
        viewers: [],
        viewCount: 0,
        viewedByMe: true,
        expiresAt: created.expiresAt.toISOString(),
        createdAt: created.createdAt.toISOString(),
      } satisfies StatusItemDTO,
    },
    { status: 201 }
  );
}
