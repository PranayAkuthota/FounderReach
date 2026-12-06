import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  Compass,
  Database,
  ExternalLink,
  LayoutGrid,
  List,
  MapPin,
  Search,
  Users,
} from 'lucide-react';
import {
  CONTACT_CONFIDENCE_LABELS,
  STARTUP_STAGE_LABELS,
  type ContactConfidence,
  type DatabaseStatsDTO,
  type FounderSummaryDTO,
  type PaginatedResponse,
  type StartupSummaryDTO,
} from '@founderreach/shared';
import { apiRequest } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Badge, ContactConfidenceBadge } from '@/components/ui/Badge';
import { EmptyState, Skeleton } from '@/components/ui/Skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/Table';
import { DatabaseOverviewSection } from '@/features/discover/DatabaseOverviewSection';

type TabMode = 'founders' | 'startups' | 'overview';

export function DiscoverPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as TabMode) || 'founders';

  const [tab, setTab] = React.useState<TabMode>(initialTab);
  const [viewMode, setViewMode] = React.useState<'grid' | 'list'>('grid');
  const [q, setQ] = React.useState('');
  const [debouncedQ, setDebouncedQ] = React.useState('');
  const [sector, setSector] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [role, setRole] = React.useState('');
  const [emailConfidence, setEmailConfidence] = React.useState<ContactConfidence | ''>('');
  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [q]);

  const { data: statsData } = useQuery({
    queryKey: ['database-stats'],
    queryFn: () => apiRequest<{ stats: DatabaseStatsDTO }>('/database/stats'),
  });

  const foundersQuery = useQuery({
    queryKey: ['founders', { debouncedQ, sector, location, role, emailConfidence, page }],
    enabled: tab === 'founders',
    queryFn: () => {
      const params = new URLSearchParams();
      if (debouncedQ) params.set('q', debouncedQ);
      if (sector) params.set('sector', sector);
      if (location) params.set('location', location);
      if (role) params.set('role', role);
      if (emailConfidence) params.set('emailConfidence', emailConfidence);
      params.set('page', String(page));
      params.set('limit', '12');
      return apiRequest<PaginatedResponse<FounderSummaryDTO>>(`/founders?${params.toString()}`);
    },
  });

  const startupsQuery = useQuery({
    queryKey: ['startups', { debouncedQ, sector, location, page }],
    enabled: tab === 'startups',
    queryFn: () => {
      const params = new URLSearchParams();
      if (debouncedQ) params.set('q', debouncedQ);
      if (sector) params.set('sector', sector);
      if (location) params.set('location', location);
      params.set('page', String(page));
      params.set('limit', '12');
      return apiRequest<PaginatedResponse<StartupSummaryDTO>>(`/startups?${params.toString()}`);
    },
  });

  function switchTab(next: TabMode) {
    setTab(next);
    setPage(1);
    setSearchParams({ tab: next });
  }

  function clearFilters() {
    setQ('');
    setDebouncedQ('');
    setSector('');
    setLocation('');
    setRole('');
    setEmailConfidence('');
    setPage(1);
  }

  const industries = statsData?.stats.byIndustry.map((i) => i.sector) ?? [];
  const cities = statsData?.stats.byLocation.map((l) => l.city) ?? [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Indian Startup &amp; Founder Explorer
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Independently sourced Indian startups and founders with public provenance and DNS MX
            readiness.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex rounded-lg border border-border bg-card p-1 shadow-subtle">
          <button
            type="button"
            onClick={() => switchTab('founders')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'founders'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Founders ({statsData?.stats.totalFounders ?? '—'})
          </button>
          <button
            type="button"
            onClick={() => switchTab('startups')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'startups'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Startups ({statsData?.stats.totalStartups ?? '—'})
          </button>
          <button
            type="button"
            onClick={() => switchTab('overview')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'overview'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Database Overview
          </button>
        </div>
      </div>

      {tab === 'overview' ? (
        <DatabaseOverviewSection />
      ) : (
        <>
          {/* Filter Bar */}
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5 shadow-subtle">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={
                    tab === 'founders'
                      ? 'Search founders, roles, startups, or expertise...'
                      : 'Search startups, taglines, tech stack, or founders...'
                  }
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
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                  className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">All Locations</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                {tab === 'founders' && (
                  <>
                    <select
                      aria-label="Filter by founder role"
                      value={role}
                      onChange={(e) => {
                        setRole(e.target.value);
                        setPage(1);
                      }}
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">All Roles</option>
                      <option value="CEO">CEO</option>
                      <option value="CTO">CTO</option>
                      <option value="Co-founder">Co-founder</option>
                      <option value="Founder">Founder</option>
                    </select>

                    <select
                      aria-label="Filter by contact confidence"
                      value={emailConfidence}
                      onChange={(e) => {
                        setEmailConfidence(e.target.value as ContactConfidence | '');
                        setPage(1);
                      }}
                      className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">All Contact Statuses</option>
                      {Object.entries(CONTACT_CONFIDENCE_LABELS).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {tab === 'startups' && (
                  <div className="inline-flex rounded-md border border-border bg-background p-0.5">
                    <button
                      type="button"
                      aria-label="Card view"
                      onClick={() => setViewMode('grid')}
                      className={`rounded p-1.5 ${
                        viewMode === 'grid'
                          ? 'bg-muted text-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="List view"
                      onClick={() => setViewMode('list')}
                      className={`rounded p-1.5 ${
                        viewMode === 'list'
                          ? 'bg-muted text-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {(q || sector || location || role || emailConfidence) && (
                  <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                    Reset
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* FOUNDERS VIEW */}
          {tab === 'founders' && (
            <>
              {foundersQuery.isLoading ? (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <Skeleton key={idx} className="h-52" />
                  ))}
                </div>
              ) : foundersQuery.data && foundersQuery.data.items.length > 0 ? (
                <>
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {foundersQuery.data.items.map((founder) => (
                      <Card
                        key={founder.id}
                        className="flex flex-col justify-between transition-shadow hover:shadow-elevated"
                      >
                        <CardHeader className="pb-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <Link
                                to={`/app/founders/${founder.id}`}
                                className="text-sm font-semibold text-foreground hover:text-primary"
                              >
                                {founder.fullName}
                              </Link>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {founder.roleTitle}
                              </p>
                            </div>
                            <ContactConfidenceBadge
                              confidence={founder.primaryContact?.emailConfidence ?? 'UNKNOWN'}
                            />
                          </div>
                        </CardHeader>
                        <CardContent className="flex flex-1 flex-col justify-between space-y-3">
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <Link
                                to={`/app/startups/${founder.startup.slug}`}
                                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                              >
                                <Building2 className="h-3 w-3" />
                                {founder.startup.name}
                              </Link>
                              <span className="text-muted-foreground">•</span>
                              <span className="text-muted-foreground">{founder.startup.sector}</span>
                            </div>

                            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                              {founder.bioSummary}
                            </p>

                            <div className="flex flex-wrap gap-1">
                              {founder.expertiseTags.slice(0, 3).map((tag) => (
                                <Badge key={tag} variant="neutral" className="text-[11px]">
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {founder.startup.hqCity}
                            </span>
                            <Link
                              to={`/app/founders/${founder.id}`}
                              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                            >
                              View profile
                              <ArrowUpRight className="h-3 w-3" />
                            </Link>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>

                  <PaginationBar
                    page={foundersQuery.data.page}
                    totalPages={foundersQuery.data.totalPages}
                    total={foundersQuery.data.total}
                    onPageChange={setPage}
                  />
                </>
              ) : (
                <EmptyState
                  icon={Compass}
                  title="No matching founders found"
                  description="Try clearing your search or broadening the industry/location filters."
                  action={
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  }
                />
              )}
            </>
          )}

          {/* STARTUPS VIEW */}
          {tab === 'startups' && (
            <>
              {startupsQuery.isLoading ? (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <Skeleton key={idx} className="h-56" />
                  ))}
                </div>
              ) : startupsQuery.data && startupsQuery.data.items.length > 0 ? (
                <>
                  {viewMode === 'grid' ? (
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                      {startupsQuery.data.items.map((startup) => (
                        <Card
                          key={startup.id}
                          className="flex flex-col justify-between transition-shadow hover:shadow-elevated"
                        >
                          <CardHeader className="pb-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <Link
                                  to={`/app/startups/${startup.slug}`}
                                  className="text-sm font-semibold text-foreground hover:text-primary"
                                >
                                  {startup.name}
                                </Link>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  {startup.sector} • {startup.hqCity}
                                </p>
                              </div>
                              <Badge variant="primary">
                                {STARTUP_STAGE_LABELS[startup.stage]}
                              </Badge>
                            </div>
                          </CardHeader>
                          <CardContent className="flex flex-1 flex-col justify-between space-y-3">
                            <div className="space-y-2.5">
                              <p className="text-xs font-medium text-foreground">
                                {startup.tagline}
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {startup.techStack.slice(0, 4).map((tech) => (
                                  <Badge key={tech} variant="neutral" className="text-[11px]">
                                    {tech}
                                  </Badge>
                                ))}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                <span className="font-medium text-foreground">Founders: </span>
                                {startup.founders.map((f) => f.fullName).join(', ')}
                              </div>
                            </div>

                            <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                              <a
                                href={startup.websiteUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                              >
                                {startup.domain}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                              <Link
                                to={`/app/startups/${startup.slug}`}
                                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                              >
                                Details
                                <ArrowUpRight className="h-3 w-3" />
                              </Link>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Startup</TableHead>
                          <TableHead>Industry</TableHead>
                          <TableHead>Location</TableHead>
                          <TableHead>Stage</TableHead>
                          <TableHead>Founders</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {startupsQuery.data.items.map((s) => (
                          <TableRow key={s.id}>
                            <TableCell>
                              <Link
                                to={`/app/startups/${s.slug}`}
                                className="font-medium text-foreground hover:text-primary"
                              >
                                {s.name}
                              </Link>
                              <p className="text-xs text-muted-foreground">{s.domain}</p>
                            </TableCell>
                            <TableCell className="text-xs">{s.sector}</TableCell>
                            <TableCell className="text-xs">{s.hqCity}</TableCell>
                            <TableCell>
                              <Badge variant="primary">{STARTUP_STAGE_LABELS[s.stage]}</Badge>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {s.founders.map((f) => f.fullName).join(', ')}
                            </TableCell>
                            <TableCell className="text-right">
                              <Link
                                to={`/app/startups/${s.slug}`}
                                className="text-xs font-medium text-primary hover:underline"
                              >
                                Open →
                              </Link>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}

                  <PaginationBar
                    page={startupsQuery.data.page}
                    totalPages={startupsQuery.data.totalPages}
                    total={startupsQuery.data.total}
                    onPageChange={setPage}
                  />
                </>
              ) : (
                <EmptyState
                  icon={Building2}
                  title="No matching startups found"
                  description="Adjust your search query or industry/city filters."
                  action={
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  }
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function PaginationBar({
  page,
  totalPages,
  total,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
      <span>
        Page {page} of {totalPages} • {total} total records
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

