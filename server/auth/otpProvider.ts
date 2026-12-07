import crypto from 'crypto';
import { env } from '../lib/env';

export interface OtpProvider {
  sendOtp(phoneNumber: string, code: string): Promise<void>;
}

class ConsoleOtpProvider implements OtpProvider {
  async sendOtp(phoneNumber: string, code: string): Promise<void> {
    // Dev-only terminal output; never expose OTP codes in API responses or frontend code.
    process.stdout.write(`\n[GeoChat OTP] Verification code for ${phoneNumber}: ${code} (valid for 5 min)\n\n`);
  }
}

class TwilioOtpProvider implements OtpProvider {
  async sendOtp(phoneNumber: string, code: string): Promise<void> {
    const sid = process.env.TWILIO_ACCOUNT_SID || env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN || env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_FROM_NUMBER || env.TWILIO_FROM_NUMBER;

    if (!sid || !token || !from) {
      throw new Error('Twilio OTP provider is selected but TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, or TWILIO_FROM_NUMBER is missing.');
    }

    const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
    const body = new URLSearchParams({
      To: phoneNumber,
      From: from,
      Body: `Your GeoChat verification code is ${code}. It expires in 5 minutes.`,
    });

    const authHeader = Buffer.from(`${sid}:${token}`).toString('base64');
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Twilio SMS delivery failed (${res.status}): ${text}`);
    }
  }
}

export function getOtpProvider(): OtpProvider {
  const provider = (process.env.OTP_PROVIDER || env.OTP_PROVIDER).toLowerCase();
  if (provider === 'twilio') {
    return new TwilioOtpProvider();
  }
  return new ConsoleOtpProvider();
}

export function generateNumericOtp(length = 6): string {
  const min = 10 ** (length - 1);
  const max = 10 ** length;
  return String(crypto.randomInt(min, max));
}

export function hashOtpCode(phoneNumber: string, code: string, salt: string): string {
  return crypto
    .createHmac('sha256', `${salt}:${phoneNumber}`)
    .update(code)
    .digest('hex');
}

export function verifyOtpHash(phoneNumber: string, code: string, salt: string, expectedHash: string): boolean {
  const candidate = hashOtpCode(phoneNumber, code, salt);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
