import { useQuery } from '@tanstack/react-query';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Building2, CheckCircle2, Database, Globe, Mail, Users } from 'lucide-react';
import type { DatabaseStatsDTO } from '@founderreach/shared';
import { apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { ContactConfidenceBadge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';

export function DatabaseOverviewSection() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['database-stats'],
    queryFn: () => apiRequest<{ stats: DatabaseStatsDTO }>('/database/stats'),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Unable to load database metrics</CardTitle>
          <CardDescription>Verify PostgreSQL is running and seeded.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { stats } = data;
  const discoveredCount =
    stats.publiclyListedEmails +
    stats.inferredContacts +
    stats.domainVerifiedContacts +
    stats.mailboxVerifiedContacts;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Building2 className="h-3.5 w-3.5 text-primary" />
              Curated Indian Startups
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">{stats.totalStartups}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Across {stats.byIndustry.length} industries &amp; {stats.byLocation.length} cities
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-primary" />
              Verified Founders
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">{stats.totalFounders}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Linked with public sources &amp; roles
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-primary" />
              Contact Coverage
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">
              {discoveredCount} / {stats.totalContacts}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {stats.publiclyListedEmails} publicly listed • {stats.unknownContacts} unknown
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
              Domain MX Verified
            </CardDescription>
            <CardTitle className="text-2xl font-semibold">
              {stats.domainVerifiedContacts}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {stats.lastVerifiedAt
              ? `Last verified ${formatDate(stats.lastVerifiedAt)}`
              : 'Live DNS check available'}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              Industry Distribution
            </CardTitle>
            <CardDescription>Live breakdown from PostgreSQL Startup records</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.byIndustry} layout="vertical" margin={{ left: 20, right: 16 }}>
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="sector"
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
                  {stats.byIndustry.map((entry) => (
                    <Cell key={entry.sector} fill="#0f766e" />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-primary" />
              Location &amp; Contact Verification Breakdown
            </CardTitle>
            <CardDescription>
              Honest provenance split—inferred patterns are never labeled verified
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Contact Verification Status
              </p>
              <div className="space-y-2">
                {stats.byContactConfidence.map((item) => (
                  <div
                    key={item.confidence}
                    className="flex items-center justify-between rounded-md border border-border bg-muted/20 px-3 py-2 text-xs"
                  >
                    <ContactConfidenceBadge confidence={item.confidence} />
                    <span className="font-mono font-semibold text-foreground">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Geographic Hubs (India)
              </p>
              <div className="flex flex-wrap gap-2">
                {stats.byLocation.map((loc) => (
                  <div
                    key={loc.city}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs"
                  >
                    <span className="font-medium text-foreground">{loc.city}</span>
                    <span className="font-mono text-muted-foreground">{loc.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

