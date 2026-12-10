import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookmarkPlus,
  Briefcase,
  Building2,
  Compass,
  ExternalLink,
  Globe,
  GraduationCap,
  Mail,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { FounderContactDTO, FounderDetailDTO } from '@founderreach/shared';
import { apiRequest, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ConfidenceBadge, ContactConfidenceBadge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';

export function FounderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();

  const { data, isLoading, isError } = useQuery({
    queryKey: ['founder-detail', user?.id, id],
    enabled: Boolean(user?.id && id),
    queryFn: () => apiRequest<{ founder: FounderDetailDTO }>(`/founders/${id}`),
  });

  const verifyMxMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ contact: FounderContactDTO }>(`/founders/${id}/verify-email`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['founder-detail', id] });
      void queryClient.invalidateQueries({ queryKey: ['founders'] });
      void queryClient.invalidateQueries({ queryKey: ['database-stats'] });
      toast({
        title: res.contact.mxValid ? 'Domain MX records verified' : 'No valid MX records found',
        description: res.contact.mxValid
          ? `Domain ${res.contact.domain} accepts mail. Individual mailbox was not probed.`
          : `DNS MX check failed for ${res.contact.domain}.`,
        variant: res.contact.mxValid ? 'success' : 'error',
      });
    },
    onError: (err) => {
      toast({
        title: 'Verification failed',
        description: err instanceof ApiError ? err.message : 'Unable to check DNS MX records.',
        variant: 'error',
      });
    },
  });

  const trackOutreachMutation = useMutation({
    mutationFn: () =>
      apiRequest('/outreach', {
        method: 'POST',
        body: JSON.stringify({ founderId: id, stage: 'DRAFTED' }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['outreach'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      toast({
        title: 'Added to Outreach Pipeline',
        description: 'View and manage status, notes, and follow-ups in Outreach Pipeline.',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Could not track founder',
        description: err instanceof ApiError ? err.message : 'Request failed.',
        variant: 'error',
      });
    },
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
          <CardTitle>Founder not found</CardTitle>
          <CardDescription>
            <Link to="/app/discover" className="text-primary hover:underline">
              ← Back to Founder Explorer
            </Link>
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const { founder } = data;
  const primary = founder.primaryContact ?? founder.contacts[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link
          to="/app/discover"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Explorer
        </Link>
        <ConfidenceBadge confidence={founder.confidence} />
      </div>

      {/* Hero Profile Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                {founder.fullName}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {founder.roleTitle} at{' '}
                <Link
                  to={`/app/startups/${founder.startup.slug}`}
                  className="font-medium text-primary hover:underline"
                >
                  {founder.startup.name}
                </Link>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" />
                  {founder.startup.sector}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {founder.startup.hqCity}
                </span>
                <a
                  href={founder.startup.websiteUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                >
                  {founder.startup.domain}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link to={`/app/studio?founderId=${founder.id}`}>
                <Button size="sm">
                  <Mail className="h-3.5 w-3.5" />
                  Draft Cold Email
                </Button>
              </Link>
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={trackOutreachMutation.isPending}
                onClick={() => trackOutreachMutation.mutate()}
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Track in Pipeline
              </Button>
              {founder.githubUrl && (
                <a href={founder.githubUrl} target="_blank" rel="noreferrer">
                  <Button variant="outline" size="sm">
                    GitHub
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
              )}
              {founder.personalSiteUrl && (
                <a href={founder.personalSiteUrl} target="_blank" rel="noreferrer">
                  <Button variant="outline" size="sm">
                    Personal Site
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
              )}
              {founder.linkedinUrl && (
                <a href={founder.linkedinUrl} target="_blank" rel="noreferrer">
                  <Button variant="outline" size="sm">
                    LinkedIn
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
              )}
              {founder.xUrl && (
                <a href={founder.xUrl} target="_blank" rel="noreferrer">
                  <Button variant="outline" size="sm">
                    X / Twitter
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm leading-relaxed text-foreground">{founder.bioSummary}</p>

          {founder.expertiseTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {founder.expertiseTags.map((tag) => (
                <Badge key={tag} variant="neutral">
                  {tag}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left 2 Columns: Background, Experience, Startup */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-primary" />
                Public Career Background
              </CardTitle>
              <CardDescription>Only publicly sourced roles and associations shown</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {founder.experiences.length > 0 ? (
                <div className="space-y-3">
                  {founder.experiences.map((exp) => (
                    <div
                      key={exp.id}
                      className="flex flex-col justify-between gap-2 rounded-md border border-border bg-muted/20 p-3 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-sm font-medium text-foreground">{exp.title}</p>
                        <p className="text-xs text-muted-foreground">{exp.organization}</p>
                        {exp.highlights && (
                          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                            {exp.highlights}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>
                          {exp.startYear ?? '?'} – {exp.isCurrent ? 'Present' : (exp.endYear ?? '?')}
                        </span>
                        <ConfidenceBadge confidence={exp.confidence} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No additional prior career entries sourced.
                </p>
              )}

              {(founder.educationSummary || founder.almaMaters.length > 0) && (
                <div className="border-t border-border pt-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <GraduationCap className="h-4 w-4 text-primary" />
                    <span>Education (Publicly Sourced)</span>
                  </div>
                  <p className="mt-1.5 text-sm text-foreground">
                    {founder.educationSummary ?? founder.almaMaters.join(', ')}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-primary" />
                Source Evidence &amp; Provenance ({founder.sources.length})
              </CardTitle>
              <CardDescription>Permitted public URLs preserving attribution</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {founder.sources.map((src) => (
                <div
                  key={src.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{src.label}</p>
                    <p className="truncate text-muted-foreground">
                      {src.sourceType} • Checked {formatDate(src.capturedAt)}
                    </p>
                  </div>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 font-medium text-primary hover:underline"
                  >
                    Open source
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Responsible Contact Discovery & DNS MX Verification */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-primary" />
                Contact &amp; Verification Status
              </CardTitle>
              <CardDescription>
                Transparent provenance—inferred addresses are never labeled mailbox-verified.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {primary ? (
                <>
                  <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Classification</span>
                      <ContactConfidenceBadge confidence={primary.emailConfidence} />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Email</span>
                      <span className="font-mono font-medium text-foreground">
                        {primary.email ?? 'Not publicly listed (Unknown)'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Domain</span>
                      <span className="font-mono text-foreground">{primary.domain}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Domain MX Status</span>
                      {primary.mxValid === true ? (
                        <Badge variant="primary">MX Valid (Mailbox Unverified)</Badge>
                      ) : primary.mxValid === false ? (
                        <Badge variant="danger">MX Failed / Missing</Badge>
                      ) : (
                        <span className="text-muted-foreground">Not checked yet</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Discovery</span>
                      <span className="text-foreground">{primary.discoveryMethod}</span>
                    </div>
                    {primary.patternUsed && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Pattern</span>
                        <span className="font-mono text-foreground">{primary.patternUsed}</span>
                      </div>
                    )}
                    {primary.sourceUrl && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">Evidence Source</span>
                        <a
                          href={primary.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                        >
                          View source
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        {primary.verifiedAt ? 'Last MX Check' : 'Source Researched'}
                      </span>
                      <span className="text-foreground">
                        {founder.researchInsights.lastCheckedAt
                          ? formatDate(founder.researchInsights.lastCheckedAt)
                          : 'Unchecked'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-md border border-border bg-muted/10 p-3 text-xs leading-relaxed">
                    <p className="font-medium text-foreground">Why this classification?</p>
                    <p className="mt-1 text-muted-foreground">
                      {founder.researchInsights.confidenceExplanation}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    loading={verifyMxMutation.isPending}
                    onClick={() => verifyMxMutation.mutate()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Check Domain DNS MX
                  </Button>

                  <div className="rounded-md border border-border bg-card p-3 text-[11px] leading-relaxed text-muted-foreground">
                    <div className="mb-1 flex items-center gap-1.5 font-medium text-foreground">
                      <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                      <span>Responsible Verification Policy</span>
                    </div>
                    DNS MX checks confirm whether <span className="font-mono">{primary.domain}</span>{' '}
                    receives email. FounderReach does not perform intrusive SMTP mailbox probing or
                    send test emails to real founders.
                  </div>

                  {primary.verifications.length > 0 && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <p className="text-xs font-semibold text-foreground">
                        Verification History
                      </p>
                      {primary.verifications.map((v) => (
                        <div
                          key={v.id}
                          className="rounded border border-border bg-background p-2.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between font-medium">
                            <span>
                              {v.method} • {v.mailProvider ?? (v.mxValid ? 'MX Valid' : 'Failed')}
                            </span>
                            <span className="text-muted-foreground">{formatDate(v.checkedAt)}</span>
                          </div>
                          <p className="mt-1 text-muted-foreground">{v.notes}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">No contact record present.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-primary" />
                Founder Research Panel
              </CardTitle>
              <CardDescription>
                What is verified, what remains uncertain, and next public research steps
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="rounded-md border border-primary/20 bg-accent/40 p-3">
                <p className="font-semibold text-foreground">Suggested Next Research Action</p>
                <p className="mt-1 leading-relaxed text-foreground/90">
                  {founder.researchInsights.suggestedNextAction}
                </p>
              </div>

              {founder.researchInsights.missingInfo.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-foreground">
                    <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                    Missing / Unverified Information ({founder.researchInsights.missingInfo.length})
                  </p>
                  <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                    {founder.researchInsights.missingInfo.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <p className="mb-1.5 font-semibold text-foreground">Ethical Research Checklist</p>
                <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                  {founder.researchInsights.researchSuggestions.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Company Summary</CardTitle>
              <CardDescription>{founder.startupFull.tagline}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p className="leading-relaxed text-muted-foreground">
                {founder.startupFull.whyWorkHere}
              </p>
              <Link to={`/app/startups/${founder.startup.slug}`} className="block">
                <Button variant="secondary" size="sm" className="w-full">
                  View Full Startup Profile
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

