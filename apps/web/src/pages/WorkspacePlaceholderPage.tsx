import { useQuery } from '@tanstack/react-query';
import { Activity, Database, Layers, ShieldCheck } from 'lucide-react';
import type { HealthResponse } from '@founderreach/shared';
import { apiRequest } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ConfidenceBadge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';

export function WorkspacePlaceholderPage({
  title,
  description,
  milestone,
}: {
  title: string;
  description: string;
  milestone: string;
}) {
  const { data: health, isLoading, isError } = useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<HealthResponse>('/health'),
    retry: false,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <Badge variant="primary">{milestone}</Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              API Status
            </CardTitle>
            <CardDescription>Live health check from Express backend</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-6 w-28" />
            ) : isError ? (
              <Badge variant="danger">API Unreachable</Badge>
            ) : (
              <Badge variant={health?.status === 'ok' ? 'success' : 'warning'}>
                {health?.status === 'ok' ? 'Healthy' : 'Degraded'}
              </Badge>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              PostgreSQL
            </CardTitle>
            <CardDescription>Prisma connection verification</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-6 w-32" />
            ) : (
              <Badge variant={health?.database.connected ? 'success' : 'warning'}>
                {health?.database.connected ? 'Connected' : 'Not Connected'}
              </Badge>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Guardrails
            </CardTitle>
            <CardDescription>Assignment safety enforcement</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge variant="primary">Self-Only Test Send Active</Badge>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-primary" />
            Design System & Provenance Tokens Ready
          </CardTitle>
          <CardDescription>
            Standardized badges, cards, tables, dialogs, and toast notifications are configured for
            Milestones 1–5.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <ConfidenceBadge confidence="PUBLIC" />
          <ConfidenceBadge confidence="VERIFIED" />
          <ConfidenceBadge confidence="INFERRED" />
          <ConfidenceBadge confidence="UNKNOWN" />
        </CardContent>
      </Card>
    </div>
  );
}

