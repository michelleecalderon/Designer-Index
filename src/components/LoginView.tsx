import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Lock, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { triggerHaptic } from '../utils/haptics.ts';
import { ThemeSwitch } from './ThemeSwitch.tsx';
import { AuroraBackground } from './ui/aurora-background.tsx';

interface LoginViewProps {
  onNavigateHome: () => void;
}

/**
 * Hidden /login curator sign-in view matching the editorial warm paper theme,
 * concentric 24px/14px/12px/10px/8px radii, and copyable Firebase UID helper when denied.
 */
export function LoginView({ onNavigateHome }: LoginViewProps) {
  const {
    user,
    isAdmin,
    adminConfigured,
    authLoading,
    authError,
    signInWithGoogle,
    signOut,
  } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleSignIn = async () => {
    setSubmitting(true);
    const ok = await signInWithGoogle();
    setSubmitting(false);
    if (ok) {
      onNavigateHome();
    }
  };

  const handleCopyUid = async () => {
    if (!user?.uid) return;
    try {
      await navigator.clipboard.writeText(user.uid);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = user.uid;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    triggerHaptic('success');
    setCopiedUid(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedUid(false), 2000);
  };

  const deniedNotice =
    authError ??
    (user && !isAdmin && !authLoading
      ? !adminConfigured
        ? 'Admin access is locked because ADMIN_UID or ADMIN_EMAIL is not configured on the server.'
        : `Signed in as ${user.email ?? 'this account'}, which does not match the configured admin account.`
      : null);

  return (
    <AuroraBackground className="flex flex-col items-center justify-center px-6 py-12">
      <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20">
        <ThemeSwitch />
      </div>
      <div className="w-full max-w-sm glass-surface bg-card border border-hairline rounded-[24px] p-7">
        <div className="flex items-center gap-2 text-xs font-medium text-ink-muted pb-3 mb-4 border-b border-hairline">
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Curator Access</span>
        </div>

        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink mb-2">
          Admin Sign-In
        </h1>

        <p className="text-sm text-ink-secondary leading-relaxed mb-6">
          Sign in with your authorized Google account to manage private drafts and publish entries to the archive.
        </p>

        {!authLoading && !adminConfigured && !deniedNotice && (
          <div
            role="status"
            className="mb-5 p-3 rounded-[12px] bg-danger/8 border border-danger/30 text-xs text-danger leading-relaxed"
          >
            Admin access is currently locked because neither ADMIN_UID nor ADMIN_EMAIL is configured on the server.
          </div>
        )}

        {deniedNotice && (
          <div
            role="alert"
            className="mb-5 p-3 rounded-[12px] bg-danger/8 border border-danger/30 text-xs text-danger leading-relaxed"
          >
            {deniedNotice}
          </div>
        )}

        {authLoading ? (
          <div className="h-11 w-full rounded-[10px] bg-raised animate-pulse" />
        ) : user && isAdmin ? (
          <div className="space-y-3">
            <p className="text-xs text-ink-secondary">
              Signed in as <span className="font-medium text-ink">{user.email}</span>
            </p>
            <button
              type="button"
              onClick={onNavigateHome}
              className="motion-press pad-btn-md w-full min-h-[44px] text-sm font-medium bg-ink text-card-solid rounded-[10px] hover:bg-ink-secondary cursor-pointer"
            >
              Open Curator Archive
            </button>
            <button
              type="button"
              onClick={signOut}
              className="motion-press pad-btn-md w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-hairline-strong bg-card rounded-[10px] hover:bg-raised/60 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {user && !isAdmin && (
              <div className="p-3.5 rounded-[14px] bg-raised/70 border border-hairline space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                    Your Firebase UID
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUid}
                    data-copy-pulse={copiedUid ? 'true' : undefined}
                    aria-live="polite"
                    className="haptic-copy-pop motion-press pad-btn-xs inline-flex items-center gap-1 text-xs font-medium bg-card border border-hairline-strong hover:border-ink text-ink rounded-[8px] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedUid ? (
                      <>
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>Copy UID</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="font-mono text-xs text-ink break-all select-all">
                  {user.uid}
                </p>
                <p className="text-[11px] text-ink-muted leading-snug">
                  Set this value as <span className="font-mono text-ink-secondary">ADMIN_UID</span> in Settings to authorize this account.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleSignIn}
              disabled={submitting}
              className="motion-press pad-btn-md w-full min-h-[44px] text-sm font-medium bg-ink text-card-solid rounded-[10px] hover:bg-ink-secondary disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Signing in…' : 'Continue with Google'}
            </button>

            {user && !isAdmin && (
              <button
                type="button"
                onClick={signOut}
                className="motion-press pad-btn-md w-full min-h-[44px] text-xs font-medium text-ink-secondary hover:text-ink border border-hairline-strong bg-card rounded-[10px] hover:bg-raised/60 cursor-pointer"
              >
                Sign out of {user.email || user.uid}
              </button>
            )}

            <button
              type="button"
              onClick={onNavigateHome}
              className="motion-press pad-btn-sm w-full text-xs font-medium text-ink-muted hover:text-ink rounded-[10px] cursor-pointer"
            >
              Back to Curated Index
            </button>
          </div>
        )}
      </div>
    </AuroraBackground>
  );
}
