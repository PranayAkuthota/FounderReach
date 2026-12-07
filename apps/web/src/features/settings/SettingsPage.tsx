import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Cpu,
  LogOut,
  Mail,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import type { SettingsDTO } from '@founderreach/shared';
import { apiRequest, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';

export function SettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { logout, refreshUser } = useAuth();
  const { toast } = useToast();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiRequest<{ settings: SettingsDTO }>('/settings'),
  });

  const [fullName, setFullName] = React.useState('');
  const [testEmail, setTestEmail] = React.useState('');

  React.useEffect(() => {
    if (data?.settings) {
      setFullName(data.settings.account.fullName);
      setTestEmail(data.settings.account.testEmail);
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ settings: SettingsDTO }>('/settings', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, testEmail }),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settings'] }),
        refreshUser(),
      ]);
      toast({
        title: 'Settings saved',
        description: 'Your safe self-only test-send address has been updated.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Save failed',
        description: err instanceof ApiError ? err.message : 'Unable to update settings.',
        variant: 'error',
      });
    },
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Failed to load settings</CardTitle>
          <CardDescription>Verify API connectivity and try again.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { settings } = data;

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          Workspace Settings
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your safe test-send address, inspect runtime capabilities, and view account info.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Test Email & Account Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Self-Only Test-Send Configuration
            </CardTitle>
            <CardDescription>
              All test emails are strictly restricted to your own email address below.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border border-primary/20 bg-accent/40 p-3 text-xs leading-relaxed text-foreground">
              <strong>Safe Mode Enforced ({settings.safety.safeTestSendOnly ? 'ON' : 'OFF'}):</strong>{' '}
              The backend blocks founder addresses and arbitrary recipient overrides. Only{' '}
              <span className="font-mono font-semibold">{settings.safety.selfOnlyRecipient}</span>{' '}
              can receive test sends.
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
              className="space-y-4"
            >
              <Input
                label="Full Name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <Input
                label="Verified Test-Send Email"
                type="email"
                required
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                hint="Defaults to your registration email. Used exclusively for self-test delivery."
              />
              <Button type="submit" size="sm" loading={saveMutation.isPending}>
                Save Test Email Settings
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Candidate Profile Summary */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-primary" />
              Candidate Profile Summary
            </CardTitle>
            <CardDescription>Used for matching and email personalization</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-border bg-muted/20 p-3">
              <div>
                <p className="text-muted-foreground">Completeness</p>
                <p className="mt-0.5 text-base font-semibold text-foreground">
                  {settings.profileSummary.completenessScore}%
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Skills Indexed</p>
                <p className="mt-0.5 text-base font-semibold text-foreground">
                  {settings.profileSummary.skillsCount}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Education</p>
                <p className="mt-0.5 font-medium text-foreground">
                  {settings.profileSummary.college ?? 'Not set'}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Current Role</p>
                <p className="mt-0.5 font-medium text-foreground">
                  {settings.profileSummary.currentRole ?? 'Not set'}
                </p>
              </div>
            </div>

            <Link to="/app/profile" className="inline-block">
              <Button variant="outline" size="sm">
                Edit Candidate Background &amp; Resume
              </Button>
            </Link>
          </CardContent>
        </Card>

        {/* Runtime Capabilities (SMTP & Ollama — Zero Secrets Exposed) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-primary" />
              Email Transport &amp; Local AI Status
            </CardTitle>
            <CardDescription>
              Read-only environment status (credentials are never returned to the browser)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
              <div>
                <p className="font-semibold text-foreground">
                  {settings.emailTransport?.activeProvider === 'RESEND'
                    ? 'Resend Email API (HTTPS)'
                    : settings.emailTransport?.activeProvider === 'SMTP'
                      ? 'SMTP Test Transport'
                      : 'Email Test Transport'}
                </p>
                <p className="text-muted-foreground">
                  Sender: {settings.emailTransport?.fromName ?? settings.smtp.fromName}
                  {settings.emailTransport?.activeProvider === 'SMTP'
                    ? ` • Port ${settings.smtp.port}`
                    : settings.emailTransport?.activeProvider === 'RESEND'
                      ? ' • HTTPS API (Port 443)'
                      : ' • No external provider set'}
                </p>
              </div>
              <Badge
                variant={
                  settings.emailTransport?.activeProvider === 'RESEND' || settings.smtp.configured
                    ? 'success'
                    : 'warning'
                }
              >
                {settings.emailTransport?.activeProvider === 'RESEND'
                  ? 'Resend Configured'
                  : settings.smtp.configured
                    ? 'SMTP Configured'
                    : 'Local Preview Mode'}
              </Badge>
            </div>

            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Cpu className="h-3.5 w-3.5 text-primary" />
                  Local Ollama LLM
                </p>
                <p className="text-muted-foreground">
                  Model: {settings.ollama.model}
                </p>
              </div>
              <Badge variant={settings.ollama.reachable ? 'success' : 'neutral'}>
                {settings.ollama.reachable
                  ? 'Reachable'
                  : 'Offline (Deterministic Fallback)'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Account & Logout */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-primary" />
              Account Session
            </CardTitle>
            <CardDescription>Signed in via JWT authentication</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="space-y-1.5 rounded-md border border-border bg-muted/20 p-3">
              <p>
                <span className="text-muted-foreground">Account Email:</span>{' '}
                <strong className="text-foreground">{settings.account.email}</strong>
              </p>
              <p>
                <span className="text-muted-foreground">Member Since:</span>{' '}
                <span className="text-foreground">{formatDate(settings.account.createdAt)}</span>
              </p>
            </div>

            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                logout();
                navigate('/login', { replace: true });
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out safely
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

