import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  History,
  Mail,
  PenLine,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  EMAIL_LENGTH_LABELS,
  EMAIL_PURPOSE_LABELS,
  EMAIL_TONE_LABELS,
  type EmailDraftDTO,
  type EmailLength,
  type EmailPurpose,
  type EmailTone,
  type FounderDetailDTO,
  type SendVerificationResponse,
} from '@founderreach/shared';
import { apiRequest, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ContactConfidenceBadge } from '@/components/ui/Badge';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';

export function EmailStudioPage() {
  const { id: routeDraftId } = useParams<{ id?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();

  const founderIdParam = searchParams.get('founderId');
  const matchIdParam = searchParams.get('matchId');

  const [studioTab, setStudioTab] = React.useState<'composer' | 'history'>('composer');
  const [listSearch, setListSearch] = React.useState('');
  const [listStatus, setListStatus] = React.useState<'ALL' | 'DRAFT' | 'TEST_SENT'>('ALL');
  const [activeDraftId, setActiveDraftId] = React.useState<string | null>(routeDraftId ?? null);

  // Generation options
  const [purpose, setPurpose] = React.useState<EmailPurpose>('INTERNSHIP');
  const [tone, setTone] = React.useState<EmailTone>('CONCISE_DIRECT');
  const [length, setLength] = React.useState<EmailLength>('SHORT');

  // Editor state
  const [subject, setSubject] = React.useState('');
  const [body, setBody] = React.useState('');
  const [previewMode, setPreviewMode] = React.useState(false);
  const [saveState, setSaveState] = React.useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle');
  const [confirmRegenOpen, setConfirmRegenOpen] = React.useState(false);
  const [isSendingTest, setIsSendingTest] = React.useState(false);
  const [sendError, setSendError] = React.useState<string | null>(null);
  const sendingTestRef = React.useRef(false);
  const [verificationSentInfo, setVerificationSentInfo] =
    React.useState<SendVerificationResponse | null>(null);
  const [isRefreshingVerification, setIsRefreshingVerification] = React.useState(false);
  const [lastTestReceipt, setLastTestReceipt] = React.useState<{
    summary: string;
    transportMode: string;
    recipientEmail: string;
  } | null>(null);

  const isEmailVerified = Boolean(user?.emailVerified);

  React.useEffect(() => {
    if (routeDraftId) setActiveDraftId(routeDraftId);
  }, [routeDraftId]);

  const draftsQuery = useQuery({
    queryKey: ['email-drafts', user?.id, { listSearch, listStatus }],
    enabled: Boolean(user?.id),
    queryFn: () => {
      const params = new URLSearchParams();
      if (listSearch.trim()) params.set('q', listSearch.trim());
      if (listStatus !== 'ALL') params.set('status', listStatus);
      return apiRequest<{ drafts: EmailDraftDTO[] }>(`/emails?${params.toString()}`);
    },
  });

  const targetFounderQuery = useQuery({
    queryKey: ['founder-detail', user?.id, founderIdParam],
    enabled: Boolean(user?.id && founderIdParam),
    queryFn: () => apiRequest<{ founder: FounderDetailDTO }>(`/founders/${founderIdParam}`),
  });

  const drafts = React.useMemo(() => draftsQuery.data?.drafts ?? [], [draftsQuery.data]);
  const activeDraft =
    drafts.find((d) => d.id === activeDraftId) ??
    (founderIdParam ? drafts.find((d) => d.founderId === founderIdParam) : undefined) ??
    (!founderIdParam ? drafts[0] : undefined) ??
    null;

  // Hydrate editor whenever active draft switches
  React.useEffect(() => {
    setSendError(null);
    setLastTestReceipt(null);
    if (activeDraft) {
      setSubject(activeDraft.subject);
      setBody(activeDraft.body);
      setPurpose(activeDraft.purpose);
      setTone(activeDraft.tone);
      setLength(activeDraft.length);
      setSaveState('saved');
    } else {
      setSubject('');
      setBody('');
      setSaveState('idle');
    }
  }, [activeDraft?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const generateMutation = useMutation({
    mutationFn: (payload: {
      founderId: string;
      matchId?: string;
      purpose: EmailPurpose;
      tone: EmailTone;
      length: EmailLength;
    }) =>
      apiRequest<{ draft: EmailDraftDTO }>('/emails/generate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setActiveDraftId(res.draft.id);
      setSubject(res.draft.subject);
      setBody(res.draft.body);
      setSaveState('saved');
      setSearchParams({});
      navigate(`/app/studio/${res.draft.id}`, { replace: true });
      void queryClient.invalidateQueries({ queryKey: ['email-drafts'] });
      toast({
        title: 'Personalized email drafted',
        description: `Grounded in ${res.draft.explanation.commonalities.length} verified shared point(s).`,
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Could not generate email',
        description: err instanceof ApiError ? err.message : 'Generation failed.',
        variant: 'error',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: {
      draftId: string;
      subject: string;
      body: string;
      purpose: EmailPurpose;
      tone: EmailTone;
      length: EmailLength;
    }) =>
      apiRequest<{ draft: EmailDraftDTO }>(`/emails/${payload.draftId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          subject: payload.subject,
          body: payload.body,
          purpose: payload.purpose,
          tone: payload.tone,
          length: payload.length,
        }),
      }),
    onSuccess: () => {
      setSaveState('saved');
      void queryClient.invalidateQueries({ queryKey: ['email-drafts'] });
    },
    onError: (err) => {
      setSaveState('dirty');
      toast({
        title: 'Save failed',
        description: err instanceof ApiError ? err.message : 'Unable to save draft.',
        variant: 'error',
      });
    },
  });

  const regenerateMutation = useMutation({
    mutationFn: (payload: { draftId: string; confirmOverwrite: boolean }) =>
      apiRequest<{ draft: EmailDraftDTO }>(`/emails/${payload.draftId}/regenerate`, {
        method: 'POST',
        body: JSON.stringify({
          purpose,
          tone,
          length,
          confirmOverwrite: payload.confirmOverwrite,
        }),
      }),
    onSuccess: (res) => {
      setConfirmRegenOpen(false);
      setSubject(res.draft.subject);
      setBody(res.draft.body);
      setSaveState('saved');
      void queryClient.invalidateQueries({ queryKey: ['email-drafts'] });
      toast({ title: 'Draft regenerated', variant: 'success' });
    },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'CONFIRM_OVERWRITE_REQUIRED') {
        setConfirmRegenOpen(true);
        return;
      }
      toast({
        title: 'Regenerate failed',
        description: err instanceof ApiError ? err.message : 'Unable to regenerate.',
        variant: 'error',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (draftId: string) =>
      apiRequest<{ deleted: boolean }>(`/emails/${draftId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setActiveDraftId(null);
      navigate('/app/studio', { replace: true });
      void queryClient.invalidateQueries({ queryKey: ['email-drafts'] });
      toast({ title: 'Draft discarded', variant: 'default' });
    },
  });

  const testSendMutation = useMutation({
    mutationFn: ({ draftId, idempotencyKey }: { draftId: string; idempotencyKey: string }) =>
      apiRequest<{
        draft: EmailDraftDTO;
        testSend: {
          recipientEmail: string;
          transportMode: string;
          deliveryStatus?: string;
          delivered: boolean;
          previewed: boolean;
          messageId: string;
          summary: string;
        };
      }>(`/emails/${draftId}/test-send`, {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey }),
        timeoutMs: 45000,
      }),
  });

  const sendVerificationMutation = useMutation({
    mutationFn: () =>
      apiRequest<SendVerificationResponse>('/auth/send-verification', {
        method: 'POST',
      }),
    onSuccess: (res) => {
      if (res.alreadyVerified) {
        void refreshUser();
        toast({
          title: 'Account email verified',
          description: res.summary,
          variant: 'success',
        });
        return;
      }
      setVerificationSentInfo(res);
      toast({
        title:
          res.transportMode === 'BREVO' || res.transportMode === 'RESEND'
            ? `Verification link sent to ${res.email}`
            : 'Verification token updated (local preview)',
        description: res.summary,
        variant:
          res.transportMode === 'BREVO' || res.transportMode === 'RESEND'
            ? 'success'
            : 'default',
      });
    },
    onError: (err) => {
      toast({
        title: 'Verification email failed',
        description: err instanceof ApiError ? err.message : 'Unable to send verification email.',
        variant: 'error',
      });
    },
  });

  async function handleRefreshVerificationStatus() {
    setIsRefreshingVerification(true);
    try {
      await refreshUser();
    } finally {
      setIsRefreshingVerification(false);
    }
  }

  async function handleTestSend() {
    if (!activeDraft || sendingTestRef.current) return;
    if (!isEmailVerified) {
      const msg =
        'Verify ownership of your account email before sending test emails. Click "Verify Email" above first.';
      setSendError(msg);
      toast({
        title: 'Email verification required',
        description: msg,
        variant: 'error',
      });
      return;
    }
    sendingTestRef.current = true;
    setIsSendingTest(true);
    setSendError(null);
    setLastTestReceipt(null);

    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `test-send-${activeDraft.id}-${crypto.randomUUID()}`
        : `test-send-${activeDraft.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const res = await testSendMutation.mutateAsync({
        draftId: activeDraft.id,
        idempotencyKey,
      });
      setLastTestReceipt({
        summary: res.testSend.summary,
        transportMode: res.testSend.transportMode,
        recipientEmail: res.testSend.recipientEmail,
      });
      void queryClient.invalidateQueries({ queryKey: ['email-drafts'] });
      toast({
        title:
          res.testSend.transportMode === 'BREVO'
            ? `Accepted by Brevo for ${res.testSend.recipientEmail}`
            : res.testSend.transportMode === 'RESEND'
              ? `Accepted by Resend for ${res.testSend.recipientEmail}`
              : res.testSend.delivered
                ? `Test email accepted via SMTP for ${res.testSend.recipientEmail}`
                : 'Safe self-test preview recorded (no external email sent)',
        description: res.testSend.summary,
        variant: res.testSend.delivered ? 'success' : 'default',
      });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Unable to send test email. Check your email provider configuration.';
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        void refreshUser();
      }
      setSendError(msg);
      toast({
        title: 'Test send failed',
        description: msg,
        variant: 'error',
      });
    } finally {
      sendingTestRef.current = false;
      setIsSendingTest(false);
    }
  }

  // Gentle debounced autosave (1.5s after user stops typing, only when valid length)
  React.useEffect(() => {
    if (!activeDraft || saveState !== 'dirty') return;
    if (subject.trim().length < 3 || body.trim().length < 20) return;

    const timer = setTimeout(() => {
      setSaveState('saving');
      updateMutation.mutate({
        draftId: activeDraft.id,
        subject,
        body,
        purpose,
        tone,
        length,
      });
    }, 1500);

    return () => clearTimeout(timer);
  }, [subject, body, purpose, tone, length, saveState, activeDraft]); // eslint-disable-line react-hooks/exhaustive-deps

  const wordCount = React.useMemo(() => {
    const trimmed = body.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [body]);

  const allActivities = React.useMemo(() => {
    return drafts
      .flatMap((d) =>
        d.activities.map((a) => ({
          ...a,
          founderName: d.founder.fullName,
          startupName: d.founder.startup.name,
          draftSubject: d.subject,
        })),
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [drafts]);

  return (
    <div className="space-y-6">
      {/* Header & Safe Guardrail Notice */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Personalized Email Studio
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Evidence-grounded cold outreach composer with transparent personalization &amp;
            self-only test sending.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-card p-1 shadow-subtle">
          <button
            type="button"
            onClick={() => setStudioTab('composer')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              studioTab === 'composer'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <PenLine className="h-3.5 w-3.5" />
            Studio &amp; Drafts ({drafts.length})
          </button>
          <button
            type="button"
            onClick={() => setStudioTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              studioTab === 'history'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Activity &amp; Test History ({allActivities.length})
          </button>
        </div>
      </div>

      {/* Non-negotiable Safe Mode Banner */}
      <div className="flex flex-col justify-between gap-2 rounded-lg border border-primary/25 bg-accent/40 px-4 py-3 text-xs sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2 text-foreground">
          <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
          <span>
            <strong>Safe Assignment Mode Active:</strong> Real founders are never emailed. Test
            sends are locked strictly to your authenticated account email:{' '}
            <span className="font-mono font-semibold">{user?.email}</span>
          </span>
          {isEmailVerified ? (
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" />
              Verified Email
            </Badge>
          ) : (
            <Badge variant="warning">Verification Required</Badge>
          )}
        </div>
        <Link to="/app/settings" className="shrink-0 font-medium text-primary hover:underline">
          Account settings →
        </Link>
      </div>

      {/* Account Email Ownership Verification Notice */}
      {!isEmailVerified ? (
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <p className="font-semibold">
                Verify your account email ({user?.email}) before sending test emails
              </p>
              <p className="text-amber-900">
                To prevent unverified self-sends, test emails are disabled until you confirm
                ownership of <span className="font-mono font-semibold">{user?.email}</span> via a
                one-time 30-minute verification link.
              </p>
              {verificationSentInfo && (
                <p className="rounded border border-amber-300/70 bg-white/70 px-2.5 py-1.5 font-medium text-amber-950">
                  {verificationSentInfo.summary}
                </p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              loading={sendVerificationMutation.isPending}
              onClick={() => sendVerificationMutation.mutate()}
            >
              <Mail className="h-3.5 w-3.5" />
              {verificationSentInfo ? 'Resend Verification Email' : 'Verify Email'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={isRefreshingVerification}
              onClick={() => void handleRefreshVerificationStatus()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Status
            </Button>
          </div>
        </div>
      ) : (
        verificationSentInfo && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-950">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>Email ownership confirmed:</strong>{' '}
              <span className="font-mono font-semibold">{user?.email}</span> is verified and ready
              to receive self-only test emails.
            </span>
          </div>
        )
      )}

      {studioTab === 'history' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              Email Audit &amp; Test-Send History
            </CardTitle>
            <CardDescription>
              Every draft creation, manual edit, local preview, and self-test delivery logged in
              PostgreSQL.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {allActivities.length === 0 ? (
              <EmptyState
                icon={Mail}
                title="No email activity yet"
                description="Generate a draft for any recommended founder and run a self-only test send."
                action={
                  <Link to="/app/for-you">
                    <Button size="sm">Browse For You Matches</Button>
                  </Link>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {allActivities.map((act) => (
                  <div
                    key={act.id}
                    className="flex flex-col justify-between gap-2 rounded-md border border-border bg-muted/15 p-3 text-xs sm:flex-row sm:items-center"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            act.type === 'TEST_SENT'
                              ? act.transportMode === 'BREVO' ||
                                act.transportMode === 'RESEND' ||
                                act.transportMode === 'SMTP'
                                ? 'success'
                                : 'primary'
                              : 'neutral'
                          }
                        >
                          {act.type}
                        </Badge>
                        <span className="font-semibold text-foreground">
                          {act.founderName} ({act.startupName})
                        </span>
                        {act.transportMode !== 'NONE' && (
                          <Badge variant="neutral">
                            {act.transportMode === 'BREVO'
                              ? 'Brevo API Accepted (Self-Test)'
                              : act.transportMode === 'RESEND'
                                ? 'Resend API Accepted (Self-Test)'
                                : act.transportMode === 'SMTP'
                                  ? 'SMTP Accepted (Self-Test)'
                                  : 'Local Preview (No External Email Sent)'}
                          </Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground">
                        Subject: {act.draftSubject}
                        {act.recipientEmail ? ` • To: ${act.recipientEmail}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {formatDate(act.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Sidebar: Saved Drafts List */}
          <div className="space-y-3 lg:col-span-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Saved Drafts</CardTitle>
                <div className="mt-2 space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <input
                      type="text"
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                      placeholder="Filter drafts..."
                      className="h-8 w-full rounded-md border border-input bg-background pl-8 pr-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                  <div className="flex gap-1">
                    {(['ALL', 'DRAFT', 'TEST_SENT'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setListStatus(st)}
                        className={`flex-1 rounded px-2 py-1 text-[11px] font-medium ${
                          listStatus === st
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {st === 'ALL' ? 'All' : st === 'DRAFT' ? 'Drafts' : 'Test Sent'}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="max-h-[540px] space-y-2 overflow-y-auto pt-0">
                {draftsQuery.isLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : drafts.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No saved drafts yet. Pick a founder from{' '}
                    <Link to="/app/for-you" className="text-primary hover:underline">
                      For You
                    </Link>{' '}
                    to start.
                  </p>
                ) : (
                  drafts.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setActiveDraftId(d.id);
                        setSearchParams({});
                        navigate(`/app/studio/${d.id}`);
                      }}
                      className={`w-full rounded-md border p-3 text-left transition-colors ${
                        activeDraft?.id === d.id
                          ? 'border-primary bg-accent/50'
                          : 'border-border bg-card hover:bg-muted/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-foreground">
                          {d.founder.fullName}
                        </p>
                        <Badge variant={d.lastTestSentAt ? 'success' : 'neutral'} className="text-[10px]">
                          {d.lastTestSentAt ? 'Test Sent' : d.isEdited ? 'Edited' : 'Draft'}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{d.founder.startup.name}</p>
                      <p className="mt-1 truncate text-xs text-foreground">{d.subject}</p>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Main Area: Composer + Evidence Panel */}
          <div className="space-y-5 lg:col-span-8">
            {/* Case 1: Arrived with ?founderId=... to generate a new draft */}
            {founderIdParam && targetFounderQuery.data?.founder && !activeDraft && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-primary" />
                    Generate Email for {targetFounderQuery.data.founder.fullName}
                  </CardTitle>
                  <CardDescription>
                    {targetFounderQuery.data.founder.roleTitle} at{' '}
                    {targetFounderQuery.data.founder.startup.name}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium">Email Purpose</label>
                      <select
                        aria-label="Email purpose"
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value as EmailPurpose)}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {Object.entries(EMAIL_PURPOSE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Tone</label>
                      <select
                        aria-label="Email tone"
                        value={tone}
                        onChange={(e) => setTone(e.target.value as EmailTone)}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {Object.entries(EMAIL_TONE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium">Length</label>
                      <select
                        aria-label="Email length"
                        value={length}
                        onChange={(e) => setLength(e.target.value as EmailLength)}
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {Object.entries(EMAIL_LENGTH_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <Button
                    type="button"
                    loading={generateMutation.isPending}
                    onClick={() =>
                      generateMutation.mutate({
                        founderId: founderIdParam,
                        ...(matchIdParam ? { matchId: matchIdParam } : {}),
                        purpose,
                        tone,
                        length,
                      })
                    }
                  >
                    <Sparkles className="h-4 w-4" />
                    Generate Evidence-Grounded Draft
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Case 2: Active Draft Editor */}
            {activeDraft ? (
              <>
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/app/founders/${activeDraft.founder.id}`}
                            className="text-base font-semibold text-foreground hover:text-primary"
                          >
                            {activeDraft.founder.fullName}
                          </Link>
                          <span className="text-xs text-muted-foreground">
                            {activeDraft.founder.roleTitle}
                          </span>
                          <ContactConfidenceBadge
                            confidence={
                              activeDraft.founder.primaryContact?.emailConfidence ?? 'UNKNOWN'
                            }
                          />
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Building2 className="h-3.5 w-3.5" />
                          {activeDraft.founder.startup.name} • {activeDraft.founder.startup.sector}
                          {activeDraft.matchSummary && (
                            <>
                              {' '}
                              • Match Score:{' '}
                              <strong className="text-foreground">
                                {activeDraft.matchSummary.score}/100
                              </strong>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        {saveState === 'saving' && (
                          <span className="inline-flex items-center gap-1 text-muted-foreground">
                            <Clock className="h-3.5 w-3.5 animate-spin" />
                            Saving...
                          </span>
                        )}
                        {saveState === 'saved' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Saved
                          </span>
                        )}
                        {saveState === 'dirty' && (
                          <span className="text-amber-700">Unsaved changes</span>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {/* Controls Row */}
                    <div className="grid gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Purpose
                        </label>
                        <select
                          aria-label="Draft email purpose"
                          value={purpose}
                          onChange={(e) => {
                            setPurpose(e.target.value as EmailPurpose);
                            setSaveState('dirty');
                          }}
                          className="h-8 w-full rounded-md border border-input bg-card px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {Object.entries(EMAIL_PURPOSE_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Tone
                        </label>
                        <select
                          aria-label="Draft email tone"
                          value={tone}
                          onChange={(e) => {
                            setTone(e.target.value as EmailTone);
                            setSaveState('dirty');
                          }}
                          className="h-8 w-full rounded-md border border-input bg-card px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {Object.entries(EMAIL_TONE_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                          Length
                        </label>
                        <select
                          aria-label="Draft email length"
                          value={length}
                          onChange={(e) => {
                            setLength(e.target.value as EmailLength);
                            setSaveState('dirty');
                          }}
                          className="h-8 w-full rounded-md border border-input bg-card px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {Object.entries(EMAIL_LENGTH_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full"
                          loading={regenerateMutation.isPending}
                          onClick={() => {
                            if (activeDraft.isEdited || saveState === 'dirty') {
                              setConfirmRegenOpen(true);
                            } else {
                              regenerateMutation.mutate({
                                draftId: activeDraft.id,
                                confirmOverwrite: false,
                              });
                            }
                          }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Regenerate
                        </Button>
                      </div>
                    </div>

                    {/* Edit vs Preview Mode Toggle */}
                    <div className="flex items-center justify-between">
                      <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setPreviewMode(false)}
                          className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                            !previewMode ? 'bg-card text-foreground shadow-subtle' : 'text-muted-foreground'
                          }`}
                        >
                          <PenLine className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode(true)}
                          className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                            previewMode ? 'bg-card text-foreground shadow-subtle' : 'text-muted-foreground'
                          }`}
                        >
                          <Eye className="h-3 w-3" />
                          Live Preview
                        </button>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <Badge
                          variant={wordCount >= 70 && wordCount <= 155 ? 'success' : 'warning'}
                        >
                          {wordCount} words
                        </Badge>
                        <Badge variant="neutral">{activeDraft.generationMode}</Badge>
                      </div>
                    </div>

                    {previewMode ? (
                      <div className="space-y-3 rounded-lg border border-border bg-background p-5">
                        <div className="border-b border-border pb-3 text-xs">
                          <p>
                            <span className="text-muted-foreground">Test Recipient:</span>{' '}
                            <span className="font-mono font-medium">{user?.email}</span>{' '}
                            <span className="text-muted-foreground">
                              (Authenticated Account — Self-Only Safe Mode)
                            </span>
                          </p>
                          <p className="mt-1">
                            <span className="text-muted-foreground">Subject:</span>{' '}
                            <strong className="text-foreground">{subject}</strong>
                          </p>
                        </div>
                        <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                          {body}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <Input
                          label="Subject"
                          value={subject}
                          onChange={(e) => {
                            setSubject(e.target.value);
                            setSaveState('dirty');
                          }}
                        />
                        <Textarea
                          label="Email Body"
                          className="min-h-[240px] font-sans leading-relaxed"
                          value={body}
                          onChange={(e) => {
                            setBody(e.target.value);
                            setSaveState('dirty');
                          }}
                        />
                      </div>
                    )}

                    {sendError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-md border border-destructive/35 bg-destructive/5 p-3 text-xs text-destructive"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <p className="font-semibold">Unable to send test email</p>
                          <p className="mt-0.5">{sendError}</p>
                        </div>
                      </div>
                    )}

                    {lastTestReceipt && (
                      <div
                        className={
                          lastTestReceipt.transportMode === 'BREVO' ||
                          lastTestReceipt.transportMode === 'RESEND' ||
                          lastTestReceipt.transportMode === 'SMTP'
                            ? 'rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950'
                            : 'rounded-md border border-primary/25 bg-accent/40 p-3 text-xs text-foreground'
                        }
                      >
                        <p className="font-semibold">
                          {lastTestReceipt.transportMode === 'BREVO'
                            ? 'Accepted by Brevo for Self-Test'
                            : lastTestReceipt.transportMode === 'RESEND'
                              ? 'Accepted by Resend for Self-Test'
                              : lastTestReceipt.transportMode === 'SMTP'
                                ? 'Accepted via SMTP for Self-Test'
                                : 'Local Self-Test Preview Recorded (No External Email Sent)'}
                        </p>
                        <p className="mt-0.5">{lastTestReceipt.summary}</p>
                      </div>
                    )}

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => deleteMutation.mutate(activeDraft.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Discard Draft
                      </Button>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          loading={updateMutation.isPending}
                          onClick={() => {
                            setSaveState('saving');
                            updateMutation.mutate({
                              draftId: activeDraft.id,
                              subject,
                              body,
                              purpose,
                              tone,
                              length,
                            });
                          }}
                        >
                          Save Draft
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          loading={isSendingTest || testSendMutation.isPending}
                          disabled={!isEmailVerified || isSendingTest || testSendMutation.isPending}
                          title={
                            !isEmailVerified
                              ? 'Verify your account email before sending test emails'
                              : undefined
                          }
                          onClick={() => void handleTestSend()}
                        >
                          <Send className="h-3.5 w-3.5" />
                          {isSendingTest || testSendMutation.isPending
                            ? 'Sending Test Email...'
                            : 'Send Test Email to Myself'}
                        </Button>
                      </div>
                    </div>
                    {!isEmailVerified && (
                      <p className="text-right text-[11px] text-amber-800">
                        Verify <span className="font-mono">{user?.email}</span> above to unlock self-only
                        test sending.
                      </p>
                    )}
                  </CardContent>
                </Card>

                {/* Personalization Explanation & Evidence Panel */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-primary" />
                      Personalization Explanation &amp; Provenance
                    </CardTitle>
                    <CardDescription>
                      Auditable breakdown of every verified fact used—and what was excluded.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    {activeDraft.explanation.isConservativeFallback && (
                      <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                          Conservative mode applied: minimal direct overlap was found, so no
                          commonalities were assumed or invented.
                        </span>
                      </div>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-1.5 rounded-md border border-border bg-muted/20 p-3">
                        <p className="font-semibold text-foreground">Candidate Facts Used</p>
                        {activeDraft.explanation.candidateFactsUsed.length > 0 ? (
                          <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                            {activeDraft.explanation.candidateFactsUsed.map((f, i) => (
                              <li key={i}>{f}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-muted-foreground">Only candidate name used.</p>
                        )}
                      </div>

                      <div className="space-y-1.5 rounded-md border border-border bg-muted/20 p-3">
                        <p className="font-semibold text-foreground">Founder &amp; Startup Facts Used</p>
                        <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                          {activeDraft.explanation.founderFactsUsed.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    {activeDraft.explanation.commonalities.length > 0 && (
                      <div>
                        <p className="mb-1.5 font-semibold text-foreground">
                          Verified Commonalities Referenced
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {activeDraft.explanation.commonalities.map((c, i) => (
                            <Badge key={i} variant="success">
                              {c}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeDraft.explanation.excludedFacts.length > 0 && (
                      <div className="rounded-md border border-border bg-background p-3 text-muted-foreground">
                        <p className="font-semibold text-foreground">
                          Deliberately Excluded (Unverified / Missing)
                        </p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {activeDraft.explanation.excludedFacts.map((ex, i) => (
                            <li key={i}>{ex}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activeDraft.explanation.sourceReferences.length > 0 && (
                      <div>
                        <p className="mb-1.5 font-semibold text-foreground">Source Evidence URLs</p>
                        <div className="flex flex-wrap gap-2">
                          {activeDraft.explanation.sourceReferences.map((ref) => (
                            <a
                              key={ref.url}
                              href={ref.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-border bg-card px-2.5 py-1 text-primary hover:bg-muted"
                            >
                              {ref.label}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : (
              !founderIdParam && (
                <EmptyState
                  icon={Mail}
                  title="Select a draft or start from a recommended founder"
                  description="Open your For You matches or Founder Explorer and click Draft Email to generate a personalized note."
                  action={
                    <Link to="/app/for-you">
                      <Button size="sm">Open For You Matches</Button>
                    </Link>
                  }
                />
              )
            )}
          </div>
        </div>
      )}

      {/* Overwrite Confirmation Dialog */}
      <Dialog
        open={confirmRegenOpen}
        onClose={() => setConfirmRegenOpen(false)}
        title="Overwrite manual edits?"
        description="You have manually edited this email draft. Regenerating will replace your current subject and body with a fresh draft using the selected purpose, tone, and length."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={() => setConfirmRegenOpen(false)}>
            Keep my edits
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={regenerateMutation.isPending}
            onClick={() => {
              if (activeDraft) {
                regenerateMutation.mutate({
                  draftId: activeDraft.id,
                  confirmOverwrite: true,
                });
              }
            }}
          >
            Yes, regenerate draft
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

