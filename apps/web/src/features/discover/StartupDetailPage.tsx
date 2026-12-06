import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Briefcase,
  Building2,
  Calendar,
  ExternalLink,
  Globe,
  MapPin,
  Users,
} from 'lucide-react';
import { STARTUP_STAGE_LABELS, type StartupDetailDTO } from '@founderreach/shared';
import { apiRequest } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ConfidenceBadge, ContactConfidenceBadge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';

export function StartupDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['startup-detail', id],
    enabled: Boolean(id),
    queryFn: () => apiRequest<{ startup: StartupDetailDTO }>(`/startups/${id}`),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Startup not found</CardTitle>
          <CardDescription>
            <Link to="/app/discover?tab=startups" className="text-primary hover:underline">
              ← Back to Startup Explorer
            </Link>
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { startup } = data;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          to="/app/discover?tab=startups"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Startup Explorer
        </Link>
        <ConfidenceBadge confidence={startup.confidence} />
      </div>

      {/* Startup Header */}
      <Card>
        <CardHeader>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                  {startup.name}
                </h1>
                <Badge variant="primary">{STARTUP_STAGE_LABELS[startup.stage]}</Badge>
              </div>
              <p className="mt-1 text-sm font-medium text-foreground">{startup.tagline}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" />
                  {startup.sector}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {startup.indiaPresence}
                </span>
                {startup.foundedYear && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Founded {startup.foundedYear}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <a href={startup.websiteUrl} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm">
                  Official Site
                  <ExternalLink className="h-3 w-3" />
                </Button>
              </a>
              {startup.careersUrl && (
                <a href={startup.careersUrl} target="_blank" rel="noreferrer">
                  <Button size="sm">
                    Careers Page
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">{startup.description}</p>

          <div className="rounded-md border border-primary/20 bg-accent/40 p-3.5 text-xs">
            <p className="font-semibold text-foreground">Why builders want to work here</p>
            <p className="mt-1 leading-relaxed text-muted-foreground">{startup.whyWorkHere}</p>
          </div>

          {startup.fundingInfo && (
            <div className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Funding (Publicly Sourced): </span>
              {startup.fundingInfo}
            </div>
          )}

          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-semibold text-foreground">Tech Stack</p>
              <div className="flex flex-wrap gap-1.5">
                {startup.techStack.map((tech) => (
                  <Badge key={tech} variant="neutral">
                    {tech}
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Briefcase className="h-3.5 w-3.5 text-primary" />
                Typical Engineering Roles
              </p>
              <div className="flex flex-wrap gap-1.5">
                {startup.hiringRoles.map((role) => (
                  <Badge key={role} variant="primary">
                    {role}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Founders at this Startup */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            Founders &amp; Technical Leaders ({startup.foundersDetailed.length})
          </CardTitle>
          <CardDescription>Click any founder to view background, sources, and contact verification</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {startup.foundersDetailed.map((f) => (
            <div
              key={f.id}
              className="flex flex-col justify-between rounded-lg border border-border bg-muted/15 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link
                      to={`/app/founders/${f.id}`}
                      className="text-sm font-semibold text-foreground hover:text-primary"
                    >
                      {f.fullName}
                    </Link>
                    <p className="text-xs text-muted-foreground">{f.roleTitle}</p>
                  </div>
                  <ContactConfidenceBadge
                    confidence={f.primaryContact?.emailConfidence ?? 'UNKNOWN'}
                  />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {f.bioSummary}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5 text-xs">
                <span className="font-mono text-muted-foreground">
                  {f.primaryContact?.email ?? 'Contact unknown'}
                </span>
                <div className="flex items-center gap-3">
                  <Link
                    to={`/app/studio?founderId=${f.id}`}
                    className="font-medium text-primary hover:underline"
                  >
                    Draft Email
                  </Link>
                  <Link
                    to={`/app/founders/${f.id}`}
                    className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary"
                  >
                    Profile
                    <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Sources */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-primary" />
            Company Sources &amp; Verification Timestamp
          </CardTitle>
          <CardDescription>Last verified: {formatDate(startup.lastVerifiedAt)}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {startup.sourceUrls.map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs text-primary hover:bg-muted"
            >
              {url}
              <ExternalLink className="h-3 w-3" />
            </a>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

