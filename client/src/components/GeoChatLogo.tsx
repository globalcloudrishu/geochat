'use client';

import React from 'react';

interface GeoChatLogoProps {
  size?: number;
  className?: string;
  showWordmark?: boolean;
}

export function GeoChatLogo({
  size = 36,
  className = '',
  showWordmark = false,
}: GeoChatLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-xs"
      >
        <defs>
          <linearGradient id="gc-bg" x1="64" y1="32" x2="448" y2="480" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#198768" />
            <stop offset="55%" stopColor="#12664E" />
            <stop offset="100%" stopColor="#0B4736" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="120" fill="url(#gc-bg)" />
        <rect x="14" y="14" width="484" height="484" rx="108" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="6" />
        <path
          d="M256 108C171 108 104 171 104 250C104 286 118 319 142 344L124 406L190 383C210 390 232 394 256 394C341 394 408 331 408 250C408 171 341 108 256 108Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
        <circle cx="256" cy="250" r="88" stroke="#11624B" strokeWidth="18" />
        <ellipse cx="256" cy="250" rx="44" ry="88" stroke="#11624B" strokeWidth="16" />
        <path d="M170 250H342" stroke="#11624B" strokeWidth="16" strokeLinecap="round" />
        <path d="M186 204C228 220 284 220 326 204" stroke="#11624B" strokeWidth="13" strokeLinecap="round" />
        <path d="M186 296C228 280 284 280 326 296" stroke="#11624B" strokeWidth="13" strokeLinecap="round" />
      </svg>
      {showWordmark && (
        <span className="font-semibold tracking-tight text-inherit">GeoChat</span>
      )}
    </span>
  );
}
