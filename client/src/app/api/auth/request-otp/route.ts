import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@server/lib/db';
import { UserModel } from '@server/models/User';
import { OtpSessionModel } from '@server/models/OtpSession';
import { normalizePhoneNumber } from '@server/auth/phone';
import { generateNumericOtp, getOtpProvider, hashOtpCode } from '@server/auth/otpProvider';
import { checkRateLimit } from '@server/middleware/rateLimit';
import { LIMITS } from '@shared/constants';

const RequestOtpSchema = z.object({
  phoneNumber: z.string().min(4).max(32),
  countryCode: z.string().min(2).max(3).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = RequestOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Please enter a valid phone number.' }, { status: 400 });
    }

    const normalized = normalizePhoneNumber(parsed.data.phoneNumber, parsed.data.countryCode);
    if (!normalized) {
      return NextResponse.json(
        { error: 'Invalid international phone number. Include a valid country code.' },
        { status: 400 }
      );
    }

    const ip = req.headers.get('x-forwarded-for') || 'local';
    const ipLimit = checkRateLimit(`otp:req:ip:${ip}`, 20, 10 * 60 * 1000);
    const phoneLimit = checkRateLimit(`otp:req:phone:${normalized.phoneNumber}`, 5, 10 * 60 * 1000);
    if (!ipLimit.allowed || !phoneLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many verification attempts. Please wait a few minutes before trying again.' },
        { status: 429 }
      );
    }

    await connectDB();

    const code = generateNumericOtp(LIMITS.OTP_LENGTH);
    const salt = crypto.randomBytes(16).toString('hex');
    const codeHash = hashOtpCode(normalized.phoneNumber, code, salt);
    const expiresAt = new Date(Date.now() + LIMITS.OTP_TTL_SECONDS * 1000);

    await OtpSessionModel.deleteMany({ phoneNumber: normalized.phoneNumber });
    await OtpSessionModel.create({
      phoneNumber: normalized.phoneNumber,
      codeHash,
      salt,
      attempts: 0,
      expiresAt,
    });

    const provider = getOtpProvider();
    await provider.sendOtp(normalized.phoneNumber, code);

    const existingUser = await UserModel.exists({ phoneNumber: normalized.phoneNumber });

    return NextResponse.json({
      ok: true,
      phoneNumber: normalized.phoneNumber,
      countryCode: normalized.countryCode,
      isExistingUser: Boolean(existingUser),
      expiresInSeconds: LIMITS.OTP_TTL_SECONDS,
    });
  } catch (err) {
    console.error('[Auth Request OTP Error]', err);
    return NextResponse.json({ error: 'Unable to send verification code.' }, { status: 500 });
  }
}
