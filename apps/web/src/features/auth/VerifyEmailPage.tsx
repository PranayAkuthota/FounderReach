import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, MailCheck, RefreshCw } from 'lucide-react';
import type { AuthUser, SendVerificationResponse } from '@founderreach/shared';
import { apiRequest, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useToast } from '@/components/ui/Toast';

type VerifyStatus = 'verifying' | 'success' | 'error' | 'missing';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();

  const [status, setStatus] = React.useState<VerifyStatus>(() => (token ? 'verifying' : 'missing'));
  const [verifiedUser, setVerifiedUser] = React.useState<AuthUser | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [resending, setResending] = React.useState(false);
  const [resendInfo, setResendInfo] = React.useState<string | null>(null);

  // Guard against React StrictMode double-execution consuming a single-use verification token twice.
  const attemptedTokenRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!token) {
      setStatus('missing');
      return;
    }

    if (attemptedTokenRef.current === token) {
      return;
    }
    attemptedTokenRef.current = token;

    let active = true;
    setStatus('verifying');
    setErrorMessage(null);

    apiRequest<{ user: AuthUser }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        if (!active) return;
        setVerifiedUser(res.user);
        setStatus('success');
        if (localStorage.getItem('founderreach_token')) {
          await refreshUser();
        }
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setErrorMessage(
          err instanceof ApiError
            ? err.message
            : 'Unable to verify your email link. Please request a new verification email.',
        );
      });

    return () => {
      active = false;
    };
  }, [token, refreshUser]);

  async function handleResend() {
    if (!user || resending) return;
    setResending(true);
    setResendInfo(null);
    try {
      const res = await apiRequest<SendVerificationResponse>('/auth/send-verification', {
        method: 'POST',
      });
      setResendInfo(res.summary);
      toast({
        title:
          res.transportMode === 'BREVO' || res.transportMode === 'RESEND'
            ? `Verification email sent to ${res.email}`
            : 'Verification token updated',
        description: res.summary,
        variant:
          res.transportMode === 'BREVO' || res.transportMode === 'RESEND' ? 'success' : 'default',
      });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Unable to send a new verification email.';
      setResendInfo(msg);
      toast({ title: 'Resend failed', description: msg, variant: 'error' });
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-background px-4 py-12">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              FR
            </span>
            <span className="text-sm text-foreground">FounderReach</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <MailCheck className="h-3.5 w-3.5 text-primary" />
            Email Ownership Verification
          </span>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>
              {status === 'verifying'
                ? 'Verifying Your Email...'
                : status === 'success'
                  ? 'Account Email Verified'
                  : status === 'missing'
                    ? 'Verification Link Missing'
                    : 'Verification Link Invalid or Expired'}
            </CardTitle>
            <CardDescription>
              {status === 'verifying'
                ? 'Checking your one-time verification token with FounderReach.'
                : status === 'success'
                  ? 'Self-only test email sending is now unlocked for your verified account email.'
                  : 'Verification links expire after 30 minutes and can only be used once.'}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {status === 'verifying' && (
              <div className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-3 text-sm text-foreground">
                <RefreshCw className="h-4 w-4 animate-spin text-primary" />
                <span>Validating verification token...</span>
              </div>
            )}

            {status === 'success' && verifiedUser && (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-950">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-semibold">
                      Verified: <span className="font-mono">{verifiedUser.email}</span>
                    </p>
                    <p className="mt-0.5">
                      Confirmed at{' '}
                      {verifiedUser.emailVerifiedAt
                        ? formatDate(verifiedUser.emailVerifiedAt)
                        : 'just now'}
                      . Test sends in Email Studio will deliver strictly to this verified address.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Link to={user ? '/app/studio' : '/login'} className="w-full">
                    <Button className="w-full">
                      {user ? 'Go to Email Studio' : 'Sign In to Email Studio'}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              </div>
            )}

            {(status === 'error' || status === 'missing') && (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold">
                      {status === 'missing'
                        ? 'No verification token was included in this URL.'
                        : 'Could not verify this link'}
                    </p>
                    <p className="mt-0.5">
                      {errorMessage ??
                        'Open Email Studio or Workspace Settings to request a fresh verification link.'}
                    </p>
                  </div>
                </div>

                {resendInfo && (
                  <p className="rounded-md border border-border bg-muted/30 p-3 text-xs text-foreground">
                    {resendInfo}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {user ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        loading={resending}
                        onClick={() => void handleResend()}
                      >
                        Resend Verification Email
                      </Button>
                      <Link to="/app/studio">
                        <Button type="button" variant="outline" size="sm">
                          Back to Email Studio
                        </Button>
                      </Link>
                    </>
                  ) : (
                    <Link to="/login" className="w-full">
                      <Button className="w-full" variant="outline">
                        Sign In to Request a New Link
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
