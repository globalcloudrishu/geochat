'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, ChevronLeft, Loader2, Lock, Phone, ShieldCheck, Smartphone, Upload, User } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import type { UserDTO } from '@shared/types';
import { GeoChatLogo } from './GeoChatLogo';

interface AuthScreenProps {
  onAuthenticated: (user: UserDTO) => void;
}

const COUNTRY_OPTIONS = [
  { code: 'US', dial: '+1', label: 'United States (+1)' },
  { code: 'IN', dial: '+91', label: 'India (+91)' },
  { code: 'GB', dial: '+44', label: 'United Kingdom (+44)' },
  { code: 'CA', dial: '+1', label: 'Canada (+1)' },
  { code: 'AU', dial: '+61', label: 'Australia (+61)' },
  { code: 'DE', dial: '+49', label: 'Germany (+49)' },
  { code: 'FR', dial: '+33', label: 'France (+33)' },
  { code: 'SG', dial: '+65', label: 'Singapore (+65)' },
  { code: 'JP', dial: '+81', label: 'Japan (+81)' },
];

type AuthStep = 'phone' | 'otp' | 'profile';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [step, setStep] = useState<AuthStep>('phone');
  const [countryCode, setCountryCode] = useState('IN');
  const [phoneInput, setPhoneInput] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [isExistingUser, setIsExistingUser] = useState(false);

  const [otpCode, setOtpCode] = useState('');
  const [registrationToken, setRegistrationToken] = useState('');

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [about, setAbout] = useState('Available');
  const [profilePicture, setProfilePicture] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        phoneNumber: string;
        countryCode: string;
        isExistingUser: boolean;
      }>('/api/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phoneNumber: phoneInput, countryCode }),
      });
      setNormalizedPhone(res.phoneNumber);
      setCountryCode(res.countryCode);
      setIsExistingUser(res.isExistingUser);
      setStep('otp');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        status: 'authenticated' | 'registration_required';
        user?: UserDTO;
        registrationToken?: string;
        phoneNumber?: string;
      }>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({
          phoneNumber: normalizedPhone || phoneInput,
          countryCode,
          code: otpCode.trim(),
        }),
      });

      if (res.status === 'authenticated' && res.user) {
        onAuthenticated(res.user);
        return;
      }

      if (res.status === 'registration_required' && res.registrationToken) {
        setRegistrationToken(res.registrationToken);
        setStep('profile');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !registrationToken) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('purpose', 'avatar');
      const res = await apiFetch<{ attachment: { url: string } }>('/api/upload', {
        method: 'POST',
        headers: { 'x-registration-token': registrationToken },
        body: fd,
      });
      setProfilePicture(res.attachment.url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: UserDTO }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          registrationToken,
          fullName: fullName.trim(),
          username: username.trim().toLowerCase(),
          about: about.trim(),
          profilePicture,
        }),
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[var(--bg-app)] text-[var(--text-primary)] grid lg:grid-cols-12">
      {/* Left Architectural Brand Column */}
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between p-12 border-r border-[var(--border-hairline)] bg-[var(--bg-rail)]">
        <div>
          <div className="flex items-center gap-3">
            <GeoChatLogo size={38} />
            <span className="text-lg font-semibold tracking-tight">GeoChat</span>
          </div>

          <h1 className="mt-16 text-4xl font-semibold tracking-tight leading-[1.12] max-w-md">
            Direct voice, video, and messaging without noise.
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-[var(--text-secondary)] max-w-sm">
            Register with your phone number, build a private contact book, and connect over real-time
            WebRTC calls or multi-participant conferences.
          </p>
        </div>

        <div className="space-y-4 border-t border-[var(--border-hairline)] pt-8 text-sm text-[var(--text-secondary)]">
          <div className="flex items-start gap-3">
            <Lock className="h-4 w-4 mt-0.5 text-[var(--accent)] shrink-0" />
            <span>End-to-end encrypted messages, status updates, and WebRTC calls.</span>
          </div>
          <div className="flex items-start gap-3">
            <Phone className="h-4 w-4 mt-0.5 text-[var(--accent)] shrink-0" />
            <span>Peer-to-peer WebRTC calls and dedicated SFU routing for group video rooms.</span>
          </div>
          <div className="pt-2">
            <Link
              href="/download"
              className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Get GeoChat for Android & iOS
            </Link>
          </div>
        </div>
      </aside>

      {/* Right Interactive Auth Stage */}
      <main className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[420px]">
          <div className="flex lg:hidden items-center justify-between gap-2.5 mb-8">
            <div className="flex items-center gap-2.5">
              <GeoChatLogo size={34} />
              <span className="text-base font-semibold tracking-tight">GeoChat</span>
            </div>
            <Link
              href="/download"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--accent)]"
            >
              <Smartphone className="h-3.5 w-3.5" />
              Get App
            </Link>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-7 sm:p-8 shadow-sm">
            {step === 'phone' && (
              <form onSubmit={handleRequestOtp} className="space-y-5">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight">Sign in or create account</h2>
                  <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                    Enter your mobile number to receive a 6-digit verification code.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label htmlFor="country" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Country / Region
                    </label>
                    <select
                      id="country"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                      className="w-full h-11 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm focus:outline-none focus:border-[var(--accent)]"
                    >
                      {COUNTRY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Phone Number
                    </label>
                    <input
                      id="phone"
                      type="tel"
                      required
                      autoFocus
                      placeholder="e.g. 9876543210 or +919876543210"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm font-mono-code focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                {error && (
                  <p role="alert" className="text-xs text-[var(--danger)] font-medium">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading || !phoneInput.trim()}
                  className="w-full h-11 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      Continue
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {step === 'otp' && (
              <form onSubmit={handleVerifyOtp} className="space-y-5">
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('phone');
                      setOtpCode('');
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] mb-3 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Change number
                  </button>
                  <h2 className="text-xl font-semibold tracking-tight">Verify your number</h2>
                  <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                    {isExistingUser ? 'Welcome back. ' : ''}Enter the 6-digit code sent to{' '}
                    <span className="font-mono-code text-[var(--text-primary)]">{normalizedPhone}</span>.
                  </p>
                </div>

                <div>
                  <label htmlFor="otp" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    6-Digit Code
                  </label>
                  <input
                    id="otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    autoFocus
                    placeholder="000000"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full h-12 px-4 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-lg tracking-[0.35em] text-center font-mono-code focus:outline-none focus:border-[var(--accent)]"
                  />
                  <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                    In local console mode, check the server terminal output for the generated verification code.
                  </p>
                </div>

                {error && (
                  <p role="alert" className="text-xs text-[var(--danger)] font-medium">
                    {error}
                  </p>
                )}

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleRequestOtp}
                    className="h-11 px-4 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-sm font-medium transition-colors cursor-pointer"
                  >
                    Resend
                  </button>
                  <button
                    type="submit"
                    disabled={loading || otpCode.length !== 6}
                    className="flex-1 h-11 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify & Continue'}
                  </button>
                </div>
              </form>
            )}

            {step === 'profile' && (
              <form onSubmit={handleCompleteRegistration} className="space-y-5">
                <div>
                  <h2 className="text-xl font-semibold tracking-tight">Complete your profile</h2>
                  <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                    Choose how contacts will recognize you on GeoChat.
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-hidden flex items-center justify-center shrink-0">
                    {profilePicture ? (
                      <img src={profilePicture} alt="Profile preview" className="h-full w-full object-cover" />
                    ) : (
                      <User className="h-6 w-6 text-[var(--text-muted)]" />
                    )}
                  </div>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs font-medium cursor-pointer transition-colors">
                    {uploadingAvatar ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    {profilePicture ? 'Change photo' : 'Upload photo'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={handleAvatarUpload}
                    />
                  </label>
                </div>

                <div className="space-y-3">
                  <div>
                    <label htmlFor="fullName" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Full Name
                    </label>
                    <input
                      id="fullName"
                      type="text"
                      required
                      maxLength={64}
                      placeholder="Aarav Mehta"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <label htmlFor="username" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Username
                    </label>
                    <input
                      id="username"
                      type="text"
                      required
                      minLength={3}
                      maxLength={28}
                      placeholder="aarav.mehta"
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
                      }
                      className="w-full h-10 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm font-mono-code focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <label htmlFor="about" className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      About (optional)
                    </label>
                    <input
                      id="about"
                      type="text"
                      maxLength={160}
                      value={about}
                      onChange={(e) => setAbout(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-sm focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                {error && (
                  <p role="alert" className="text-xs text-[var(--danger)] font-medium">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading || fullName.trim().length < 2 || username.trim().length < 3}
                  className="w-full h-11 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <>
                      <Check className="h-4 w-4" />
                      Create Account
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
