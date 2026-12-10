import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BarChart, Bar, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity,
  ArrowRight,
  Bookmark,
  Building2,
  FileText,
  Mail,
  Send,
  Sparkles,
} from 'lucide-react';
import type { DashboardSummaryDTO } from '@founderreach/shared';
import { apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ContactConfidenceBadge } from '@/components/ui/Badge';
import { EmptyState, Skeleton } from '@/components/ui/Skeleton';

export function DashboardPage() {
  const { user } = useAuth();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard-summary', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => apiRequest<{ summary: DashboardSummaryDTO }>('/dashboard/summary'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Unable to load dashboard</CardTitle>
          <CardDescription>Verify the API and PostgreSQL are reachable.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { summary } = data;
  const { totals } = summary;
  const totalPipelineCount = summary.outreachDistribution.reduce((s, d) => s + d.count, 0);
  const totalContactsCount = summary.emailConfidenceDistribution.reduce((s, d) => s + d.count, 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Welcome, {user?.fullName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live workspace metrics computed directly from PostgreSQL.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/app/for-you">
            <Button variant="outline" size="sm">
              For You Matches
            </Button>
          </Link>
          <Link to="/app/studio">
            <Button size="sm">
              Open Email Studio
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-primary" />
              Indian Startup Pool
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">
              {totals.totalStartups}{' '}
              <span className="text-sm font-normal text-muted-foreground">
                / {totals.totalFounders} founders
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Profile completeness: <strong>{totals.profileCompleteness}%</strong>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Bookmark className="h-3.5 w-3.5 text-primary" />
              Saved Matches
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">{totals.savedMatchesCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs">
            <Link to="/app/for-you" className="text-primary hover:underline">
              Review recommendations →
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-primary" />
              Email Drafts
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">{totals.draftsCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs">
            <Link to="/app/studio" className="text-primary hover:underline">
              Edit in studio →
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Send className="h-3.5 w-3.5 text-primary" />
              Self-Test Emails
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">{totals.selfTestEmailsCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {(totals.resendAcceptedCount ?? 0) > 0
              ? `${totals.resendAcceptedCount} Resend Accepted • ${totals.smtpSentCount ?? 0} SMTP • ${totals.localPreviewCount} Local Preview`
              : `${totals.smtpSentCount ?? totals.smtpDeliveredCount} SMTP • ${totals.localPreviewCount} Local Preview`}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Outreach Pipeline Distribution</CardTitle>
            <CardDescription>Current founders tracked by stage</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {totalPipelineCount === 0 ? (
              <EmptyState
                icon={Send}
                title="No outreach items yet"
                description="Draft an email for a founder to populate your outreach funnel."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.outreachDistribution}
                  layout="vertical"
                  margin={{ left: 20, right: 16 }}
                >
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={120}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '6px',
                      borderColor: '#e2e8f0',
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                    {summary.outreachDistribution.map((entry) => (
                      <Cell key={entry.stage} fill="#0f766e" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Email Confidence Distribution</CardTitle>
            <CardDescription>Provenance breakdown across curated founder contacts</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {totalContactsCount === 0 ? (
              <EmptyState
                icon={Mail}
                title="No contacts seeded"
                description="Run the startup database seed to populate founder contacts."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.emailConfidenceDistribution}
                  layout="vertical"
                  margin={{ left: 24, right: 16 }}
                >
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={135}
                    tick={{ fontSize: 11, fill: '#334155' }}
                  />
                  <Tooltip
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '6px',
                      borderColor: '#e2e8f0',
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                    {summary.emailConfidenceDistribution.map((entry) => (
                      <Cell key={entry.confidence} fill="#334155" />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top Matches & Recent Drafts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                Top Matching Founders
              </CardTitle>
              <CardDescription>Ranked for your saved candidate background</CardDescription>
            </div>
            <Link to="/app/for-you" className="text-xs font-medium text-primary hover:underline">
              View all →
            </Link>
          </CardHeader>
          <CardContent>
            {summary.topMatches.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="No matches computed yet"
                description="Complete your background to generate ranked founder matches."
                action={
                  <Link to="/app/profile">
                    <Button size="sm">Complete Profile</Button>
                  </Link>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {summary.topMatches.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/15 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/app/founders/${m.founderId}`}
                        className="font-semibold text-foreground hover:text-primary"
                      >
                        {m.founderName}
                      </Link>
                      <p className="truncate text-muted-foreground">
                        {m.roleTitle} • {m.startupName} ({m.sector})
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <ContactConfidenceBadge confidence={m.emailConfidence} />
                      <Badge variant="primary">{m.score}/100</Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-primary" />
                Recent Drafts
              </CardTitle>
              <CardDescription>Resume editing or run a self-test send</CardDescription>
            </div>
            <Link to="/app/studio" className="text-xs font-medium text-primary hover:underline">
              Open Studio →
            </Link>
          </CardHeader>
          <CardContent>
            {summary.recentDrafts.length === 0 ? (
              <EmptyState
                icon={Mail}
                title="No email drafts yet"
                description="Generate your first personalized email from any founder recommendation."
              />
            ) : (
              <div className="space-y-2.5">
                {summary.recentDrafts.map((d) => (
                  <Link
                    key={d.id}
                    to={`/app/studio/${d.id}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/15 px-3 py-2.5 text-xs transition-colors hover:bg-muted/30"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">{d.subject}</p>
                      <p className="truncate text-muted-foreground">
                        {d.founderName} ({d.startupName}) • {d.wordCount} words
                      </p>
                    </div>
                    <Badge variant={d.lastTestSentAt ? 'success' : 'neutral'}>
                      {d.lastTestSentAt ? 'Tested' : 'Draft'}
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            Recent Outreach &amp; Email Activity
          </CardTitle>
          <CardDescription>Audit log of drafts, edits, status changes, and self-test sends</CardDescription>
        </CardHeader>
        <CardContent>
          {summary.recentActivity.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No activity logged yet"
              description="Actions you take in Email Studio and Outreach Pipeline appear here chronologically."
            />
          ) : (
            <div className="space-y-2">
              {summary.recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="flex flex-col justify-between gap-2 rounded border border-border px-3 py-2 text-xs sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="neutral">{act.type}</Badge>
                    <span className="font-medium text-foreground">
                      {act.founderName} ({act.startupName})
                    </span>
                    {act.transportMode !== 'NONE' && (
                      <span className="text-muted-foreground">
                        •{' '}
                        {act.transportMode === 'BREVO'
                          ? 'Brevo accepted (self)'
                          : act.transportMode === 'RESEND'
                            ? 'Resend accepted (self)'
                            : act.transportMode === 'SMTP'
                              ? 'SMTP accepted (self)'
                              : 'Local preview'}{' '}
                        ({act.recipientEmail})
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {formatDate(act.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
