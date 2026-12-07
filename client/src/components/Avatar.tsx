'use client';

import React, { useEffect, useState } from 'react';

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7',
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
  xl: 'h-20 w-20',
};

const DOT_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-2 w-2 border',
  sm: 'h-2.5 w-2.5 border-[1.5px]',
  md: 'h-3 w-3 border-2',
  lg: 'h-3.5 w-3.5 border-2',
  xl: 'h-4 w-4 border-2',
};

/**
 * WhatsApp-style default profile avatar silhouette.
 * Shown whenever no profile picture is set, hidden by privacy settings, or image load fails.
 */
function DefaultWhatsAppAvatar({
  sizeClass,
  name,
}: {
  sizeClass: string;
  name: string;
}) {
  return (
    <div
      role="img"
      aria-label={`${name} default profile avatar`}
      className={`${sizeClass} aspect-square shrink-0 rounded-full flex items-end justify-center overflow-hidden border border-[var(--border-hairline)] bg-[#DFE5E7] dark:bg-[#374248] select-none`}
    >
      <svg
        viewBox="0 0 212 212"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-hidden="true"
      >
        <path
          d="M106 113.5c-21.6 0-39.1-17.5-39.1-39.1S84.4 35.3 106 35.3s39.1 17.5 39.1 39.1-17.5 39.1-39.1 39.1zm0 19.6c37.2 0 68.5 23.1 78.6 56.1-19.5 14.3-43.1 22.8-68.6 22.8h-20c-25.5 0-49.1-8.5-68.6-22.8 10.1-33 41.4-56.1 78.6-56.1z"
          className="fill-[#FFFFFF] dark:fill-[#AEBAC1]"
        />
      </svg>
    </div>
  );
}

export function Avatar({ src, name, size = 'md', isOnline, className = '' }: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const showImage = Boolean(src) && !imgFailed;

  return (
    <div className={`relative inline-flex shrink-0 aspect-square items-center justify-center ${className}`}>
      {showImage ? (
        <img
          src={src!}
          alt={name}
          onError={() => setImgFailed(true)}
          className={`${SIZE_CLASSES[size]} aspect-square shrink-0 rounded-full object-cover border border-[var(--border-hairline)] bg-[#DFE5E7] dark:bg-[#374248]`}
        />
      ) : (
        <DefaultWhatsAppAvatar sizeClass={SIZE_CLASSES[size]} name={name} />
      )}
      {isOnline && (
        <span
          aria-label="Online"
          className={`absolute bottom-0 right-0 rounded-full bg-[var(--accent)] border-[var(--bg-surface)] ${DOT_CLASSES[size]}`}
        />
      )}
    </div>
  );
}
