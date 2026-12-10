import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  Building2,
  ChevronDown,
  ChevronUp,
  Info,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  MATCH_CATEGORY_LABELS,
  STARTUP_STAGE_LABELS,
  type CandidateProfileDTO,
  type DatabaseStatsDTO,
  type MatchCategory,
  type MatchDTO,
  type MatchStatsDTO,
  type PaginatedResponse,
  type StartupStage,
} from '@founderreach/shared';
import { apiRequest, ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ContactConfidenceBadge } from '@/components/ui/Badge';
import { EmptyState, Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';

const CATEGORY_VARIANT: Record<MatchCategory, 'success' | 'primary' | 'warning' | 'neutral'> = {
  STRONG_MATCH: 'success',
  GOOD_MATCH: 'primary',
  POTENTIAL_MATCH: 'warning',
  LOW_INFORMATION: 'neutral',
};

export function ForYouPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();

  const [q, setQ] = React.useState('');
  const [debouncedQ, setDebouncedQ] = React.useState('');
  const [sector, setSector] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [stage, setStage] = React.useState<StartupStage | ''>('');
  const [role, setRole] = React.useState('');
  const [category, setCategory] = React.useState<MatchCategory | ''>('');
  const [savedOnly, setSavedOnly] = React.useState(false);
  const [sort, setSort] = React.useState<'score_desc' | 'confidence_desc' | 'startup_asc'>('score_desc');
  const [page, setPage] = React.useState(1);
  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>({});

  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  const profileQuery = useQuery({
    queryKey: ['candidate-profile', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => apiRequest<{ profile: CandidateProfileDTO }>('/profile'),
  });

  const dbStatsQuery = useQuery({
    queryKey: ['database-stats'],
    queryFn: () => apiRequest<{ stats: DatabaseStatsDTO }>('/database/stats'),
  });

  const matchStatsQuery = useQuery({
    queryKey: ['match-stats', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => apiRequest<{ stats: MatchStatsDTO }>('/matches/stats'),
  });

  const matchesQuery = useQuery({
    queryKey: [
      'matches',
      user?.id,
      { debouncedQ, sector, location, stage, role, category, savedOnly, sort, page },
    ],
    enabled: Boolean(user?.id),
    queryFn: () => {
      const params = new URLSearchParams();
      if (debouncedQ) params.set('q', debouncedQ);
      if (sector) params.set('sector', sector);
      if (location) params.set('location', location);
      if (stage) params.set('stage', stage);
      if (role) params.set('role', role);
      if (category) params.set('category', category);
      if (savedOnly) params.set('savedOnly', 'true');
      params.set('sort', sort);
      params.set('page', String(page));
      params.set('limit', '10');
      return apiRequest<PaginatedResponse<MatchDTO>>(`/matches?${params.toString()}`);
    },
  });

  const refreshMutation = useMutation({
    mutationFn: () => apiRequest<{ refreshedCount: number }>('/matches/refresh', { method: 'POST' }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['matches'] });
      void queryClient.invalidateQueries({ queryKey: ['match-stats'] });
      toast({
        title: 'Recommendations refreshed',
        description: `Re-scored ${res.refreshedCount} founders deterministically from your latest profile.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Refresh failed',
        description: err instanceof ApiError ? err.message : 'Could not refresh matches.',
        variant: 'error',
      });
    },
  });

  const saveMutation = useMutation({
    mutationFn: ({ matchId, isSaved }: { matchId: string; isSaved: boolean }) =>
      apiRequest<{ match: MatchDTO }>(`/matches/${matchId}/save`, {
        method: 'PATCH',
        body: JSON.stringify({ isSaved }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['matches'] });
      void queryClient.invalidateQueries({ queryKey: ['match-stats'] });
    },
    onError: (err) => {
      toast({
        title: 'Action failed',
        description: err instanceof ApiError ? err.message : 'Could not update saved state.',
        variant: 'error',
      });
    },
  });

  function clearFilters() {
    setQ('');
    setDebouncedQ('');
    setSector('');
    setLocation('');
    setStage('');
    setRole('');
    setCategory('');
    setSavedOnly(false);
    setPage(1);
  }

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const profile = profileQuery.data?.profile;
  const hasEmptyProfile =
    profile &&
    profile.skills.length === 0 &&
    profile.interests.length === 0 &&
    profile.preferredSectors.length === 0 &&
    profile.targetRoles.length === 0;

  const isIncompleteProfile = profile && !hasEmptyProfile && profile.completenessScore < 65;

  const industries = dbStatsQuery.data?.stats.byIndustry.map((i) => i.sector) ?? [];
  const cities = dbStatsQuery.data?.stats.byLocation.map((l) => l.city) ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            For You — Ranked Founder Recommendations
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Deterministic, explainable matches weighted by skills, industry, role, experience,
            location, and education.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={savedOnly ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setSavedOnly(!savedOnly);
              setPage(1);
            }}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Saved ({matchStatsQuery.data?.stats.savedCount ?? 0})
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={refreshMutation.isPending}
            onClick={() => refreshMutation.mutate()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recalculate
          </Button>
        </div>
      </div>

      {/* Empty or Incomplete Profile Callout */}
      {hasEmptyProfile && (
        <div className="flex flex-col justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50/70 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-semibold text-amber-950">
                Your candidate profile has no skills or preferences yet
              </p>
              <p className="mt-0.5 text-xs text-amber-900">
                All founders are marked &ldquo;Low Information&rdquo; until you upload your resume
                or add your technical skills, interests, and preferred roles.
              </p>
            </div>
          </div>
          <Link to="/app/profile" className="shrink-0">
            <Button size="sm">
              <UserCheck className="h-3.5 w-3.5" />
              Complete My Background
            </Button>
          </Link>
        </div>
      )}

      {isIncompleteProfile && (
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-primary/20 bg-accent/40 p-3.5 text-xs sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-foreground">
            <Info className="h-4 w-4 shrink-0 text-primary" />
            <span>
              Profile completeness is <strong>{profile.completenessScore}%</strong>. Adding past
              projects, location preferences, and college improves match confidence.
            </span>
          </div>
          <Link to="/app/profile" className="font-medium text-primary hover:underline">
            Improve profile →
          </Link>
        </div>
      )}

      {/* Match Stats Strip */}
      {matchStatsQuery.data && (
        <div className="grid gap-3 sm:grid-cols-4">
          {matchStatsQuery.data.stats.byCategory.map((item) => (
            <button
              key={item.category}
              type="button"
              onClick={() => {
                setCategory(category === item.category ? '' : item.category);
                setPage(1);
              }}
              className={`rounded-lg border p-3 text-left transition-colors ${
                category === item.category
                  ? 'border-primary bg-accent/60'
                  : 'border-border bg-card hover:bg-muted/30'
              }`}
            >
              <p className="text-[11px] font-medium text-muted-foreground">{item.label}</p>
              <p className="mt-0.5 text-lg font-semibold text-foreground">{item.count}</p>
            </button>
          ))}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3.5 shadow-subtle lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search founder, startup, or role..."
            className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by industry"
            value={sector}
            onChange={(e) => {
              setSector(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">All Industries</option>
            {industries.map((ind) => (
              <option key={ind} value={ind}>
                {ind}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by city"
            value={location}
            onChange={(e) => {
              setLocation(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">All Locations</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by startup stage"
            value={stage}
            onChange={(e) => {
              setStage(e.target.value as StartupStage | '');
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">All Stages</option>
            {Object.entries(STARTUP_STAGE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by founder role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">All Roles</option>
            <option value="CTO">CTO</option>
            <option value="CEO">CEO</option>
            <option value="Co-founder">Co-founder</option>
          </select>

          <select
            aria-label="Sort matches"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="score_desc">Highest Score</option>
            <option value="confidence_desc">Highest Confidence</option>
            <option value="startup_asc">Startup A–Z</option>
          </select>

          {(q || sector || location || stage || role || category || savedOnly) && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* Results List */}
      {matchesQuery.isLoading ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full" />
          ))}
        </div>
      ) : matchesQuery.isError ? (
        <Card>
          <CardHeader>
            <CardTitle>Failed to load recommendations</CardTitle>
            <CardDescription>Please check your API connection and try again.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" size="sm" onClick={() => void matchesQuery.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : matchesQuery.data && matchesQuery.data.items.length > 0 ? (
        <>
          <div className="space-y-4">
            {matchesQuery.data.items.map((match) => {
              const isOpen = Boolean(expandedIds[match.id]);
              return (
                <Card key={match.id} className="transition-shadow hover:shadow-elevated">
                  <CardContent className="p-5">
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                      {/* Left Info */}
                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/app/founders/${match.founder.id}`}
                            className="text-base font-semibold text-foreground hover:text-primary"
                          >
                            {match.founder.fullName}
                          </Link>
                          <span className="text-xs text-muted-foreground">
                            {match.founder.roleTitle}
                          </span>
                          <Badge variant={CATEGORY_VARIANT[match.category]}>
                            {MATCH_CATEGORY_LABELS[match.category]}
                          </Badge>
                          <ContactConfidenceBadge
                            confidence={match.founder.primaryContact?.emailConfidence ?? 'UNKNOWN'}
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <Link
                            to={`/app/startups/${match.founder.startup.slug}`}
                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                          >
                            <Building2 className="h-3.5 w-3.5" />
                            {match.founder.startup.name}
                          </Link>
                          <span>•</span>
                          <span>{match.founder.startup.sector}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {match.founder.startup.hqCity}
                          </span>
                          <span>•</span>
                          <span>{STARTUP_STAGE_LABELS[match.founder.startup.stage]}</span>
                        </div>

                        {/* Top 3 Reasons */}
                        <div className="space-y-1.5 rounded-md border border-border bg-muted/20 p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Why this founder matches you
                          </p>
                          <ul className="space-y-1 text-xs text-foreground">
                            {match.reasons.slice(0, 3).map((reason, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
                                <span>{reason}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {/* Right Score & Actions */}
                      <div className="flex shrink-0 flex-row items-center justify-between gap-4 border-t border-border pt-3 lg:flex-col lg:items-end lg:border-t-0 lg:pt-0">
                        <div className="flex items-center gap-4 lg:flex-col lg:items-end lg:gap-1">
                          <div className="text-left lg:text-right">
                            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                              Match Score
                            </p>
                            <p className="font-mono text-2xl font-bold text-foreground">
                              {match.score}
                              <span className="text-xs font-normal text-muted-foreground">/100</span>
                            </p>
                          </div>
                          <Badge
                            variant={
                              match.confidenceLevel === 'HIGH'
                                ? 'success'
                                : match.confidenceLevel === 'MEDIUM'
                                  ? 'primary'
                                  : 'warning'
                            }
                          >
                            {match.confidenceScore}% Coverage ({match.confidenceLevel})
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant={match.isSaved ? 'default' : 'outline'}
                            size="sm"
                            disabled={saveMutation.isPending}
                            onClick={() =>
                              saveMutation.mutate({
                                matchId: match.id,
                                isSaved: !match.isSaved,
                              })
                            }
                          >
                            <Bookmark
                              className={`h-3.5 w-3.5 ${match.isSaved ? 'fill-current' : ''}`}
                            />
                            {match.isSaved ? 'Saved' : 'Save'}
                          </Button>
                          <Link to={`/app/studio?founderId=${match.founder.id}&matchId=${match.id}`}>
                            <Button size="sm">
                              <Mail className="h-3.5 w-3.5" />
                              Draft Email
                            </Button>
                          </Link>
                          <Link to={`/app/founders/${match.founder.id}`}>
                            <Button variant="outline" size="sm">
                              View Profile
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        </div>
                      </div>
                    </div>

                    {/* Expandable Explanation Toggle */}
                    <div className="mt-3 border-t border-border pt-2.5">
                      <button
                        type="button"
                        onClick={() => toggleExpanded(match.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                      >
                        {isOpen ? (
                          <>
                            <ChevronUp className="h-3.5 w-3.5" />
                            Hide full scoring breakdown
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3.5 w-3.5" />
                            Inspect 6-dimension scoring breakdown &amp; missing data
                          </>
                        )}
                      </button>

                      {isOpen && (
                        <div className="mt-4 space-y-4 rounded-lg border border-border bg-background p-4">
                          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                            {match.scoreBreakdown.dimensions.map((dim) => (
                              <div
                                key={dim.key}
                                className="rounded-md border border-border bg-card p-3 text-xs"
                              >
                                <div className="flex items-center justify-between font-medium">
                                  <span>{dim.label}</span>
                                  <span className="font-mono text-foreground">
                                    {dim.weightedPoints} / {dim.maxPoints}
                                  </span>
                                </div>
                                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                  <div
                                    className="h-full bg-primary"
                                    style={{ width: `${Math.round(dim.rawScore * 100)}%` }}
                                  />
                                </div>
                                {dim.matchedItems.length > 0 && (
                                  <p className="mt-2 text-[11px] text-emerald-800">
                                    <strong>Matched:</strong> {dim.matchedItems.join(', ')}
                                  </p>
                                )}
                                {dim.relatedItems.length > 0 && (
                                  <p className="mt-1 text-[11px] text-primary">
                                    <strong>Related:</strong> {dim.relatedItems.join(', ')}
                                  </p>
                                )}
                                {dim.missingNotes.length > 0 && (
                                  <p className="mt-1 text-[11px] text-muted-foreground">
                                    <strong>Missing:</strong> {dim.missingNotes.join('; ')}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>

                          {match.sharedEvidence.length > 0 && (
                            <div>
                              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Shared Evidence (Exact vs. Related)
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {match.sharedEvidence.map((ev, i) => (
                                  <Badge
                                    key={i}
                                    variant={ev.isExact ? 'success' : 'primary'}
                                    className="text-[11px]"
                                  >
                                    {ev.isExact ? 'Exact' : 'Related'}: {ev.label}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}

                          {match.missingInfo.length > 0 && (
                            <div className="rounded border border-border bg-muted/20 p-2.5 text-[11px] text-muted-foreground">
                              <strong className="text-foreground">Missing data (0 pts awarded): </strong>
                              {match.missingInfo.join(' • ')}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
            <span>
              Page {matchesQuery.data.page} of {matchesQuery.data.totalPages} •{' '}
              {matchesQuery.data.total} recommendations
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= matchesQuery.data.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      ) : (
        <EmptyState
          icon={Sparkles}
          title="No recommendations match these filters"
          description="Try resetting filters or turning off Saved Only to view all matched Indian founders."
          action={
            <Button variant="outline" size="sm" onClick={clearFilters}>
              Reset filters
            </Button>
          }
        />
      )}
    </div>
  );
}

