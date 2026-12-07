'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, X } from 'lucide-react';
import { computeSafetyNumber } from '@/lib/e2ee';

interface EncryptionModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  scope: 'chat' | 'call' | 'status';
  selfPublicKey?: string | null;
  peerPublicKey?: string | null;
  isActiveE2EE: boolean;
}

export function EncryptionModal({
  open,
  onClose,
  title,
  subtitle,
  scope,
  selfPublicKey,
  peerPublicKey,
  isActiveE2EE,
}: EncryptionModalProps) {
  const [blocks, setBlocks] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    computeSafetyNumber(selfPublicKey, peerPublicKey || selfPublicKey).then(setBlocks);
  }, [open, peerPublicKey, selfPublicKey]);

  if (!open) return null;

  const copyLine =
    scope === 'call'
      ? 'Voice and video streams in this 1:1 call use WebRTC DTLS-SRTP media encryption with verified ECDH identity keys.'
      : scope === 'status'
        ? 'Your 24-hour status updates are protected with end-to-end encryption and shared only with recipients permitted by your Status privacy setting.'
        : 'Messages and attachments in this chat are secured with ECDH P-256 + AES-256-GCM end-to-end encryption. Only you and the recipient hold the keys.';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Encryption verification"
    >
      <div className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold">{title}</h3>
              <p className="text-[11px] text-[var(--text-muted)]">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-lg hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/25">
            <ShieldCheck className="h-5 w-5 text-[var(--accent)] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-[var(--text-primary)]">
              <div className="font-semibold text-[var(--accent)] mb-1 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isActiveE2EE ? 'End-to-End Encryption Active' : 'Transport Encryption Active'}
              </div>
              {copyLine}
            </div>
          </div>

          {selfPublicKey && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Verify Security Code
                </span>
                <span className="text-[11px] font-mono-code text-[var(--accent)]">
                  ECDH P-256 · AES-256
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 p-3.5 rounded-xl bg-[var(--bg-app)] border border-[var(--border-hairline)] text-center font-mono-code text-xs tracking-wider">
                {blocks.map((b, idx) => (
                  <span key={idx} className="py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                    {b}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                Compare these 60 digits with your contact to confirm your connection is end-to-end encrypted.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
