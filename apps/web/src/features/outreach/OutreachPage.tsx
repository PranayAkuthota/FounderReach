import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Building2,
  Calendar,
  Columns3,
  Clock,
  Mail,
  Search,
  Send,
  ShieldCheck,
  Table as TableIcon,
} from 'lucide-react';
import {
  OUTREACH_STAGE_LABELS,
  PIPELINE_STAGES,
  type OutreachItemDTO,
  type OutreachListResponse,
  type OutreachStage,
} from '@founderreach/shared';
import { apiRequest, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ContactConfidenceBadge } from '@/components/ui/Badge';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, Skeleton } from '@/components/ui/Skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import { useToast } from '@/components/ui/Toast';

function stageBadgeVariant(stage: OutreachStage): 'neutral' | 'primary' | 'success' | 'warning' | 'danger' {
  switch (stage) {
    case 'REPLIED':
    case 'INTERESTED':
    case 'MEETING_SCHEDULED':
      return 'success';
    case 'TEST_SENT':
    case 'READY_TO_SEND':
      return 'primary';
    case 'FOLLOW_UP_NEEDED':
      return 'warning';
    case 'NOT_INTERESTED':
      return 'danger';
    default:
      return 'neutral';
  }
}

function getHonestStageLabel(item: OutreachItemDTO): string {
  if (item.stage === 'TEST_SENT') {
    if (item.latestTestTransport === 'BREVO') return 'Brevo Accepted (Self Inbox)';
    if (item.latestTestTransport === 'RESEND') return 'Resend Accepted (Self Inbox)';
    if (item.latestTestTransport === 'SMTP') return 'Test Sent (Self Inbox)';
    if (item.latestTestTransport === 'LOCAL_PREVIEW') return 'Test Previewed (Local)';
    return 'Test Stage (No Email Sent)';
  }
  return OUTREACH_STAGE_LABELS[item.stage];
}

export function OutreachPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();

  const [viewMode, setViewMode] = React.useState<'table' | 'kanban'>('table');
  const [q, setQ] = React.useState('');
  const [debouncedQ, setDebouncedQ] = React.useState('');
  const [stageFilter, setStageFilter] = React.useState<OutreachStage | ''>('');
  const [sort, setSort] = React.useState<'lastAction_desc' | 'followUp_asc' | 'founder_asc'>(
    'lastAction_desc',
  );
  const [selectedItem, setSelectedItem] = React.useState<OutreachItemDTO | null>(null);

  // Drawer edit state
  const [editStage, setEditStage] = React.useState<OutreachStage>('DRAFTED');
  const [editNotes, setEditNotes] = React.useState('');
  const [editFollowUp, setEditFollowUp] = React.useState('');

  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);

  const outreachQuery = useQuery({
    queryKey: ['outreach', user?.id, { debouncedQ, stageFilter, sort }],
    enabled: Boolean(user?.id),
    queryFn: () => {
      const params = new URLSearchParams();
      if (debouncedQ) params.set('q', debouncedQ);
      if (stageFilter) params.set('stage', stageFilter);
      params.set('sort', sort);
      return apiRequest<OutreachListResponse>(`/outreach?${params.toString()}`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: {
      founderId: string;
      stage?: OutreachStage;
      notes?: string | null;
      nextFollowUpAt?: string | null;
    }) =>
      apiRequest<{ item: OutreachItemDTO }>(`/outreach/${payload.founderId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ...(payload.stage !== undefined ? { stage: payload.stage } : {}),
          ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
          ...(payload.nextFollowUpAt !== undefined
            ? { nextFollowUpAt: payload.nextFollowUpAt }
            : {}),
        }),
      }),
    onSuccess: (res) => {
      setSelectedItem(res.item);
      void queryClient.invalidateQueries({ queryKey: ['outreach'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      toast({ title: 'Outreach updated', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Update failed',
        description: err instanceof ApiError ? err.message : 'Unable to update outreach status.',
        variant: 'error',
      });
    },
  });

  function openDetail(item: OutreachItemDTO) {
    setSelectedItem(item);
    setEditStage(item.stage);
    setEditNotes(item.notes ?? '');
    setEditFollowUp(item.nextFollowUpAt ? item.nextFollowUpAt.slice(0, 10) : '');
  }

  function handleSaveDrawer(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedItem) return;
    updateMutation.mutate({
      founderId: selectedItem.founderId,
      stage: editStage,
      notes: editNotes.trim() || null,
      nextFollowUpAt: editFollowUp ? new Date(`${editFollowUp}T09:00:00.000Z`).toISOString() : null,
    });
  }

  const items = outreachQuery.data?.items ?? [];
  const stageCounts = outreachQuery.data?.stageCounts ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Outreach Pipeline
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track drafts, self-test previews, notes, and follow-up dates across every founder.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-card p-1 shadow-subtle">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'table'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <TableIcon className="h-3.5 w-3.5" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              viewMode === 'kanban'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Columns3 className="h-3.5 w-3.5" />
            Kanban
          </button>
        </div>
      </div>

      {/* Truthfulness Banner */}
      <div className="flex items-center gap-2 rounded-lg border border-primary/20 bg-accent/40 px-4 py-2.5 text-xs text-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
        <span>
          <strong>Assignment Safe Tracking:</strong> &ldquo;Test Previewed (Local)&rdquo; and
          &ldquo;Test Sent (Self Inbox)&rdquo; reflect self-only test actions—FounderReach never
          sends emails to real founders.
        </span>
      </div>

      {/* Stage Filter Strip */}
      {stageCounts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setStageFilter('')}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
              stageFilter === ''
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            }`}
          >
            All ({stageCounts.reduce((sum, s) => sum + s.count, 0)})
          </button>
          {stageCounts.map((s) => (
            <button
              key={s.stage}
              type="button"
              onClick={() => setStageFilter(stageFilter === s.stage ? '' : s.stage)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                stageFilter === s.stage
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground'
              }`}
            >
              {s.label} ({s.count})
            </button>
          ))}
        </div>
      )}

      {/* Search & Sort Bar */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3.5 shadow-subtle sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search founder, startup, or private notes..."
            className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <select
          aria-label="Sort outreach items"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
        >
          <option value="lastAction_desc">Recent Activity</option>
          <option value="followUp_asc">Next Follow-up Date</option>
          <option value="founder_asc">Founder Name A–Z</option>
        </select>
      </div>

      {/* Main Content */}
      {outreachQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : outreachQuery.isError ? (
        <Card>
          <CardHeader>
            <CardTitle>Failed to load outreach pipeline</CardTitle>
            <CardDescription>Check your connection and retry.</CardDescription>
          </CardHeader>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Send}
          title="No outreach items tracked yet"
          description="Generate a personalized draft in Email Studio or track any founder from your For You recommendations."
          action={
            <div className="flex gap-2">
              <Link to="/app/for-you">
                <Button size="sm">Browse For You Matches</Button>
              </Link>
              <Link to="/app/studio">
                <Button variant="outline" size="sm">
                  Open Email Studio
                </Button>
              </Link>
            </div>
          }
        />
      ) : viewMode === 'table' ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Founder &amp; Startup</TableHead>
              <TableHead>Contact Status</TableHead>
              <TableHead>Latest Draft Subject</TableHead>
              <TableHead>Pipeline Status</TableHead>
              <TableHead>Follow-up</TableHead>
              <TableHead>Last Activity</TableHead>
              <TableHead className="text-right">Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <Link
                    to={`/app/founders/${item.founder.id}`}
                    className="font-medium text-foreground hover:text-primary"
                  >
                    {item.founder.fullName}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {item.founder.roleTitle} • {item.founder.startup.name}
                  </p>
                </TableCell>
                <TableCell>
                  <ContactConfidenceBadge
                    confidence={item.founder.primaryContact?.emailConfidence ?? 'UNKNOWN'}
                  />
                </TableCell>
                <TableCell className="max-w-[240px]">
                  {item.latestDraft ? (
                    <Link
                      to={`/app/studio/${item.latestDraft.id}`}
                      className="block truncate text-xs font-medium text-primary hover:underline"
                    >
                      {item.latestDraft.subject}
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">No draft yet</span>
                  )}
                </TableCell>
                <TableCell>
                  <select
                    aria-label={`Status for ${item.founder.fullName}`}
                    value={item.stage}
                    onChange={(e) =>
                      updateMutation.mutate({
                        founderId: item.founderId,
                        stage: e.target.value as OutreachStage,
                      })
                    }
                    className="h-8 rounded-md border border-input bg-background px-2 text-xs font-medium text-foreground"
                  >
                    {PIPELINE_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {OUTREACH_STAGE_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  {item.stage === 'TEST_SENT' && (
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {getHonestStageLabel(item)}
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {item.nextFollowUpAt ? formatDate(item.nextFollowUpAt) : '—'}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {formatDate(item.lastActionAt)}
                </TableCell>
                <TableCell className="text-right">
                  <Button type="button" variant="outline" size="sm" onClick={() => openDetail(item)}>
                    Notes &amp; Log
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        /* Kanban Board */
        <div className="flex gap-4 overflow-x-auto pb-4">
          {PIPELINE_STAGES.map((stage) => {
            const colItems = items.filter((it) => it.stage === stage);
            return (
              <div
                key={stage}
                className="flex w-72 shrink-0 flex-col rounded-lg border border-border bg-muted/25 p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <Badge variant={stageBadgeVariant(stage)}>
                    {OUTREACH_STAGE_LABELS[stage]}
                  </Badge>
                  <span className="font-mono text-xs text-muted-foreground">{colItems.length}</span>
                </div>

                <div className="space-y-2.5">
                  {colItems.length === 0 ? (
                    <p className="rounded border border-dashed border-border py-6 text-center text-[11px] text-muted-foreground">
                      Empty stage
                    </p>
                  ) : (
                    colItems.map((item) => (
                      <Card key={item.id} className="shadow-subtle">
                        <CardContent className="space-y-2 p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-foreground">
                                {item.founder.fullName}
                              </p>
                              <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                                <Building2 className="h-3 w-3 shrink-0" />
                                {item.founder.startup.name}
                              </p>
                            </div>
                          </div>

                          <ContactConfidenceBadge
                            confidence={item.founder.primaryContact?.emailConfidence ?? 'UNKNOWN'}
                          />

                          {item.latestDraft && (
                            <p className="line-clamp-2 text-[11px] text-foreground">
                              {item.latestDraft.subject}
                            </p>
                          )}

                          {item.stage === 'TEST_SENT' && (
                            <p className="text-[10px] font-medium text-primary">
                              {getHonestStageLabel(item)}
                            </p>
                          )}

                          <div className="flex items-center justify-between border-t border-border pt-2 text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {formatDate(item.lastActionAt)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openDetail(item)}
                              className="font-medium text-primary hover:underline"
                            >
                              Manage →
                            </button>
                          </div>
                        </CardContent>
                      </Card>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Notes, Follow-Up & Activity Timeline Dialog */}
      <Dialog
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={
          selectedItem
            ? `${selectedItem.founder.fullName} — ${selectedItem.founder.startup.name}`
            : 'Outreach Details'
        }
        description={selectedItem ? selectedItem.founder.roleTitle : undefined}
        className="max-w-2xl"
      >
        {selectedItem && (
          <div className="space-y-5">
            <form onSubmit={handleSaveDrawer} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-foreground">
                    Pipeline Stage
                  </label>
                  <select
                    aria-label="Outreach pipeline stage"
                    value={editStage}
                    onChange={(e) => setEditStage(e.target.value as OutreachStage)}
                    className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {PIPELINE_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {OUTREACH_STAGE_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <Calendar className="h-3.5 w-3.5 text-primary" />
                    Next Follow-up Date
                  </label>
                  <input
                    type="date"
                    value={editFollowUp}
                    onChange={(e) => setEditFollowUp(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                  />
                </div>
              </div>

              <Textarea
                label="Private Notes"
                placeholder="Add research notes, talking points, or reply context..."
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Link to={`/app/studio?founderId=${selectedItem.founderId}`}>
                    <Button type="button" variant="outline" size="sm">
                      <Mail className="h-3.5 w-3.5" />
                      Open Email Studio
                    </Button>
                  </Link>
                  <Link to={`/app/founders/${selectedItem.founderId}`}>
                    <Button type="button" variant="ghost" size="sm">
                      Founder Profile
                    </Button>
                  </Link>
                </div>
                <Button type="submit" size="sm" loading={updateMutation.isPending}>
                  Save Changes
                </Button>
              </div>
            </form>

            {/* Activity Timeline */}
            <div className="space-y-2 border-t border-border pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Activity Timeline ({selectedItem.activities.length})
              </h4>
              {selectedItem.activities.length === 0 ? (
                <p className="text-xs text-muted-foreground">No logged events yet.</p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                  {selectedItem.activities.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between gap-2 rounded border border-border bg-muted/20 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-foreground">{act.type}</span>
                        {act.transportMode !== 'NONE' && (
                          <span className="ml-2 text-muted-foreground">
                            (
                            {act.transportMode === 'BREVO'
                              ? `Brevo API (Self) → ${act.recipientEmail}`
                              : act.transportMode === 'RESEND'
                                ? `Resend API (Self) → ${act.recipientEmail}`
                                : act.transportMode === 'SMTP'
                                  ? `Self SMTP → ${act.recipientEmail}`
                                  : `Local Preview → ${act.recipientEmail}`}
                            )
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {formatDate(act.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

