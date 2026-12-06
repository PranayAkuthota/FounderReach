import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  FileText,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge, ConfidenceBadge } from '@/components/ui/Badge';

const WORKFLOW_STEPS = [
  {
    step: '01',
    icon: FileText,
    title: 'Extract your verified background',
    description:
      'Upload a PDF resume or add your education, past companies, skills, and domain interests locally—zero paid APIs required.',
  },
  {
    step: '02',
    icon: Compass,
    title: 'Discover ranked Indian founders',
    description:
      'Match deterministically against an independently sourced database of high-signal Indian startups with transparent match reasons.',
  },
  {
    step: '03',
    icon: Mail,
    title: 'Draft evidence-grounded outreach',
    description:
      'Generate concise, editable cold emails anchored only in real shared context, verify MX deliverability, and test-send to yourself.',
  },
];

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              FR
            </span>
            <span className="text-sm font-semibold tracking-tight">FounderReach</span>
            <Badge variant="primary" className="hidden sm:inline-flex">
              India-First
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            {user ? (
              <Link to="/app/profile">
                <Button size="sm">
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="sm">
                    Sign in
                  </Button>
                </Link>
                <Link to="/register">
                  <Button size="sm">
                    Get Started
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="max-w-3xl space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-subtle">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              <span>Evidence-grounded cold outreach for Indian startups</span>
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-5xl sm:leading-[1.12]">
              Find the right founders. Build meaningful connections. Create opportunities.
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              FounderReach turns your resume into explainable founder matches across India&apos;s
              strongest startups, keeps public vs. inferred data strictly transparent, and helps you
              craft concise, truthful outreach.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to={user ? '/app/profile' : '/register'}>
                <Button size="lg">
                  {user ? 'Go to My Background' : 'Create Free Account'}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to={user ? '/app/dashboard' : '/login'}>
                <Button variant="outline" size="lg">
                  {user ? 'Open Dashboard' : 'Sign In'}
                </Button>
              </Link>
            </div>
          </div>

          <div className="mt-12 rounded-lg border border-border bg-card p-5 shadow-subtle">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Truthfulness Standard
                </p>
                <p className="mt-1 text-sm text-foreground">
                  Every startup, founder profile, and email candidate displays its exact provenance
                  level—never fabricating unverified details.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <ConfidenceBadge confidence="PUBLIC" />
                <ConfidenceBadge confidence="VERIFIED" />
                <ConfidenceBadge confidence="INFERRED" />
                <ConfidenceBadge confidence="UNKNOWN" />
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-border bg-card/60 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">End-to-end workflow</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Built for high-agency builders reaching founders directly.
                </p>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {WORKFLOW_STEPS.map(({ step, icon: Icon, title, description }) => (
                <Card key={step}>
                  <CardHeader>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent text-accent-foreground">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">{step}</span>
                    </div>
                    <CardTitle>{title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="mt-8 grid gap-3 rounded-lg border border-border bg-card p-4 text-xs text-muted-foreground sm:grid-cols-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
                <span>Zero mandatory paid API keys</span>
              </div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-primary" />
                <span>Deterministic fallback if local LLM offline</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                <span>Self-only safe test-send guardrail</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
