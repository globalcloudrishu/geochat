'use client';

import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { UserDTO } from '@shared/types';
import { apiFetch } from '@/lib/api';
import { AuthScreen } from '@/components/AuthScreen';
import { WorkspaceApp } from '@/components/WorkspaceApp';

export default function HomePage() {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    apiFetch<{ user: UserDTO }>('/api/auth/me')
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setCheckingSession(false));
  }, []);

  if (checkingSession) {
    return (
      <div className="min-h-screen w-full bg-[var(--bg-app)] flex items-center justify-center text-sm text-[var(--text-secondary)]">
        <Loader2 className="h-5 w-5 animate-spin mr-2 text-[var(--accent)]" />
        Loading GeoChat…
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(authedUser) => setUser(authedUser)} />;
  }

  return <WorkspaceApp initialUser={user} onLoggedOut={() => setUser(null)} />;
}
