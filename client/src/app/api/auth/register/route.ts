import { NextResponse } from 'next/server';
import { z } from 'zod';
import { connectDB } from '@server/lib/db';
import { env } from '@server/lib/env';
import { UserModel } from '@server/models/User';
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyRegistrationToken,
} from '@server/auth/jwt';
import { serializeSelfUser } from '@server/services/userSerializer';
import { LIMITS } from '@shared/constants';

const RegisterSchema = z.object({
  registrationToken: z.string().min(10),
  fullName: z.string().trim().min(2).max(LIMITS.MAX_FULL_NAME_LENGTH),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(LIMITS.MIN_USERNAME_LENGTH)
    .max(LIMITS.MAX_USERNAME_LENGTH)
    .regex(/^[a-z0-9_.]+$/, 'Username can contain lowercase letters, numbers, underscores, and dots.'),
  about: z.string().trim().max(LIMITS.MAX_ABOUT_LENGTH).optional(),
  profilePicture: z.string().max(500).nullable().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid registration fields.' },
        { status: 400 }
      );
    }

    const reg = await verifyRegistrationToken(parsed.data.registrationToken);
    if (!reg) {
      return NextResponse.json(
        { error: 'Phone verification session expired. Please verify your number again.' },
        { status: 401 }
      );
    }

    await connectDB();

    const existingPhone = await UserModel.findOne({ phoneNumber: reg.phoneNumber });
    if (existingPhone) {
      return NextResponse.json(
        { error: 'An account with this phone number already exists.' },
        { status: 409 }
      );
    }

    const existingUsername = await UserModel.findOne({ username: parsed.data.username });
    if (existingUsername) {
      return NextResponse.json(
        { error: 'That username is already taken. Try another.' },
        { status: 409 }
      );
    }

    const user = await UserModel.create({
      fullName: parsed.data.fullName,
      username: parsed.data.username,
      phoneNumber: reg.phoneNumber,
      countryCode: reg.countryCode,
      about: parsed.data.about || 'Available',
      profilePicture: parsed.data.profilePicture || null,
      isVerified: true,
    });

    const token = await signSessionToken({
      userId: user._id.toString(),
      phoneNumber: user.phoneNumber,
      purpose: 'session',
    });

    const includeToken = req.headers.get('x-client-platform') === 'android-native';
    const res = NextResponse.json(
      {
        user: serializeSelfUser(user, true),
        ...(includeToken ? { accessToken: token } : {}),
      },
      { status: 201 }
    );
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.COOKIE_SECURE,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error('[Auth Register Error]', err);
    return NextResponse.json({ error: 'Unable to create account.' }, { status: 500 });
  }
}
