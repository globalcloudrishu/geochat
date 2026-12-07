import mongoose from 'mongoose';
import { NextResponse } from 'next/server';
import { authenticateRequest } from '@server/middleware/auth';
import { StatusModel } from '@server/models/Status';
import { UserModel } from '@server/models/User';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const viewer = await authenticateRequest(req);
  if (!viewer) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: 'Invalid status ID.' }, { status: 400 });
  }

  const statusDoc = await StatusModel.findById(id);
  if (!statusDoc || statusDoc.expiresAt <= new Date()) {
    return NextResponse.json({ error: 'Status not found or expired.' }, { status: 404 });
  }

  const viewerId = viewer._id.toString();
  if (statusDoc.userId.toString() === viewerId) {
    return NextResponse.json({ ok: true });
  }

  const alreadyViewed = statusDoc.viewers.some((v) => v.userId.toString() === viewerId);
  if (!alreadyViewed) {
    const poster = await UserModel.findById(statusDoc.userId).select('privacySettings');
    const canTrackReceipt =
      (viewer.privacySettings?.readReceipts ?? true) &&
      (poster?.privacySettings?.readReceipts ?? true);

    if (canTrackReceipt) {
      statusDoc.viewers.push({ userId: viewer._id, viewedAt: new Date() });
      await statusDoc.save();
    }
  }

  return NextResponse.json({ ok: true });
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
    return NextResponse.json({ error: 'Invalid status ID.' }, { status: 400 });
  }

  const deleted = await StatusModel.findOneAndDelete({ _id: id, userId: viewer._id });
  if (!deleted) {
    return NextResponse.json({ error: 'Status not found.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
