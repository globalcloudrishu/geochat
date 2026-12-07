import { NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@server/lib/db';
import { env } from '@server/lib/env';
import { UserModel } from '@server/models/User';
import { OtpSessionModel } from '@server/models/OtpSession';
import { normalizePhoneNumber } from '@server/auth/phone';
import { verifyOtpHash } from '@server/auth/otpProvider';
import {
  SESSION_COOKIE_NAME,
  signRegistrationToken,
  signSessionToken,
} from '@server/auth/jwt';
import { checkRateLimit } from '@server/middleware/rateLimit';
import { serializeSelfUser } from '@server/services/userSerializer';
import { LIMITS } from '@shared/constants';

const VerifyOtpSchema = z.object({
  phoneNumber: z.string().min(4).max(32),
  countryCode: z.string().min(2).max(3).optional(),
  code: z.string().regex(/^\d{6}$/),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = VerifyOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Enter the 6-digit verification code.' }, { status: 400 });
    }

    const normalized = normalizePhoneNumber(parsed.data.phoneNumber, parsed.data.countryCode);
    if (!normalized) {
      return NextResponse.json({ error: 'Invalid phone number.' }, { status: 400 });
    }

    const rate = checkRateLimit(`otp:verify:${normalized.phoneNumber}`, 10, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many verification attempts. Request a new code.' },
        { status: 429 }
      );
    }

    await connectDB();

    const session = await OtpSessionModel.findOne({ phoneNumber: normalized.phoneNumber }).sort({
      createdAt: -1,
    });
    if (!session || session.expiresAt.getTime() < Date.now()) {
      return NextResponse.json(
        { error: 'Verification code expired. Please request a new code.' },
        { status: 400 }
      );
    }

    if (session.attempts >= LIMITS.OTP_MAX_ATTEMPTS) {
      await OtpSessionModel.deleteMany({ phoneNumber: normalized.phoneNumber });
      return NextResponse.json(
        { error: 'Maximum verification attempts exceeded. Please request a new code.' },
        { status: 400 }
      );
    }

    const valid = verifyOtpHash(normalized.phoneNumber, parsed.data.code, session.salt, session.codeHash);
    if (!valid) {
      session.attempts += 1;
      await session.save();
      return NextResponse.json({ error: 'Incorrect verification code.' }, { status: 400 });
    }

    await OtpSessionModel.deleteMany({ phoneNumber: normalized.phoneNumber });

    const existingUser = await UserModel.findOne({ phoneNumber: normalized.phoneNumber });
    if (existingUser) {
      if (!existingUser.isVerified) {
        existingUser.isVerified = true;
        await existingUser.save();
      }
      const token = await signSessionToken({
        userId: existingUser._id.toString(),
        phoneNumber: existingUser.phoneNumber,
        purpose: 'session',
      });
      const includeToken = req.headers.get('x-client-platform') === 'android-native';
      const res = NextResponse.json({
        status: 'authenticated',
        user: serializeSelfUser(existingUser, true),
        ...(includeToken ? { accessToken: token } : {}),
      });
      res.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.COOKIE_SECURE,
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      return res;
    }

    const registrationToken = await signRegistrationToken(
      normalized.phoneNumber,
      normalized.countryCode
    );

    return NextResponse.json({
      status: 'registration_required',
      registrationToken,
      phoneNumber: normalized.phoneNumber,
      countryCode: normalized.countryCode,
    });
  } catch (err) {
    console.error('[Auth Verify OTP Error]', err);
    return NextResponse.json({ error: 'Verification failed.' }, { status: 500 });
  }
}
