import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';
import { authenticateRequest } from '@server/middleware/auth';
import { verifyRegistrationToken } from '@server/auth/jwt';
import { checkRateLimit } from '@server/middleware/rateLimit';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  LIMITS,
} from '@shared/constants';

function getUploadDir(): string {
  // Store inside root /uploads folder regardless of cwd
  const cwd = process.cwd();
  return cwd.endsWith('client')
    ? path.resolve(cwd, '../uploads')
    : path.resolve(cwd, 'uploads');
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'application/zip': '.zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'audio/mpeg': '.mp3',
  'audio/webm': '.weba',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

export async function POST(req: Request) {
  try {
    const user = await authenticateRequest(req);
    const regHeader = req.headers.get('x-registration-token');
    let actorKey = user?._id.toString() || '';

    if (!user && regHeader) {
      const reg = await verifyRegistrationToken(regHeader);
      if (reg) actorKey = `reg:${reg.phoneNumber}`;
    }

    if (!actorKey) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rate = checkRateLimit(`upload:${actorKey}`, 30, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Upload rate limit exceeded.' }, { status: 429 });
    }

    const formData = await req.formData();
    const file = formData.get('file');
    const purpose = String(formData.get('purpose') || 'attachment');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
    }

    if (file.size <= 0 || file.size > LIMITS.MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: `File size must be under ${Math.round(LIMITS.MAX_UPLOAD_BYTES / (1024 * 1024))}MB.` },
        { status: 400 }
      );
    }

    const allowedList: readonly string[] =
      purpose === 'avatar' ? ALLOWED_IMAGE_MIME_TYPES : ALLOWED_ATTACHMENT_MIME_TYPES;

    if (!allowedList.includes(file.type)) {
      return NextResponse.json({ error: `Unsupported file type: ${file.type}` }, { status: 400 });
    }

    const ext = MIME_TO_EXT[file.type] || '';
    const fileId = crypto.randomUUID();
    const safeFilename = `${fileId}${ext}`;
    const uploadDir = getUploadDir();
    await fs.mkdir(uploadDir, { recursive: true });

    const arrayBuffer = await file.arrayBuffer();
    await fs.writeFile(path.join(uploadDir, safeFilename), Buffer.from(arrayBuffer));

    const kind = file.type.startsWith('image/')
      ? 'image'
      : file.type.startsWith('audio/')
        ? 'audio'
        : file.type.startsWith('video/')
          ? 'video'
          : 'file';

    return NextResponse.json({
      attachment: {
        id: fileId,
        url: `/api/uploads/${safeFilename}`,
        name: file.name.slice(0, 120),
        mimeType: file.type,
        size: file.size,
        kind,
      },
    });
  } catch (err) {
    console.error('[Upload Error]', err);
    return NextResponse.json({ error: 'Upload failed.' }, { status: 500 });
  }
}
