import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FileText,
  FolderGit2,
  GraduationCap,
  Link as LinkIcon,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import type {
  CandidateProfileDTO,
  EducationItem,
  PastCompanyItem,
  ProjectItem,
  ResumeExtractionResult,
  UpdateCandidateProfileInput,
} from '@founderreach/shared';
import { apiRequest, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { TagInput } from '@/features/profile/TagInput';

interface ProfileResponse {
  profile: CandidateProfileDTO;
  latestResume: {
    id: string;
    fileName: string;
    fileSizeBytes: number;
    extractionMethod: string;
    createdAt: string;
  } | null;
}

const SUGGESTED_SKILLS = [
  'TypeScript',
  'React',
  'Node.js',
  'Python',
  'PostgreSQL',
  'Next.js',
  'LLM',
  'FastAPI',
];

const SUGGESTED_INTERESTS = [
  'AI & LLM Applications',
  'Developer Tools',
  'Fintech',
  'B2B SaaS',
  'Consumer Tech',
  'Distributed Systems',
];

const SUGGESTED_INDUSTRIES = [
  'AI/ML',
  'Fintech',
  'DevTools',
  'SaaS',
  'Consumer',
  'HealthTech',
  'EdTech',
];

const SUGGESTED_LOCATIONS = ['Bengaluru', 'Mumbai', 'Delhi NCR', 'Hyderabad', 'Pune', 'Remote'];

const SUGGESTED_ROLES = [
  'Founding Engineer',
  'Full-Stack Intern',
  'Software Engineer',
  'AI/ML Engineer',
  'Product Engineer',
  'Founder’s Office',
];

interface FormState {
  fullName: string;
  phone: string;
  currentLocation: string;
  college: string;
  degree: string;
  graduationYear: string;
  education: EducationItem[];
  currentRole: string;
  yearsOfExperience: string;
  summary: string;
  skills: string[];
  interests: string[];
  preferredSectors: string[];
  preferredLocations: string[];
  targetRoles: string[];
  pastCompanies: PastCompanyItem[];
  projects: ProjectItem[];
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
}

function profileToForm(p: CandidateProfileDTO): FormState {
  const education: EducationItem[] =
    p.education && p.education.length > 0
      ? p.education.map((ed) => ({
          institution: ed.institution ?? '',
          degree: ed.degree ?? '',
          field: ed.field ?? '',
          startYear: ed.startYear ?? null,
          graduationYear: ed.graduationYear ?? null,
        }))
      : p.college || p.degree || p.graduationYear
        ? [
            {
              institution: p.college ?? '',
              degree: p.degree ?? '',
              field: '',
              startYear: null,
              graduationYear: p.graduationYear ?? null,
            },
          ]
        : [];

  return {
    fullName: p.fullName ?? '',
    phone: p.phone ?? '',
    currentLocation: p.currentLocation ?? '',
    college: p.college ?? education[0]?.institution ?? '',
    degree: p.degree ?? education[0]?.degree ?? '',
    graduationYear: p.graduationYear
      ? String(p.graduationYear)
      : education[0]?.graduationYear
        ? String(education[0].graduationYear)
        : '',
    education,
    currentRole: p.currentRole ?? '',
    yearsOfExperience: p.yearsOfExperience !== null ? String(p.yearsOfExperience) : '',
    summary: p.summary ?? '',
    skills: p.skills.map((s) => s.name),
    interests: p.interests ?? [],
    preferredSectors: p.preferredSectors ?? [],
    preferredLocations: p.preferredLocations ?? [],
    targetRoles: p.targetRoles ?? [],
    pastCompanies: p.pastCompanies ?? [],
    projects: p.projects ?? [],
    linkedinUrl: p.linkedinUrl ?? '',
    githubUrl: p.githubUrl ?? '',
    portfolioUrl: p.portfolioUrl ?? '',
  };
}

export function ProfilePage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const loadedUserIdRef = React.useRef<string | null>(null);

  const [form, setForm] = React.useState<FormState | null>(null);
  const [extractionReview, setExtractionReview] = React.useState<ResumeExtractionResult | null>(null);
  const [dragActive, setDragActive] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['candidate-profile', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => apiRequest<ProfileResponse>('/profile'),
  });

  React.useEffect(() => {
    const activeUserId = user?.id ?? null;
    if (!activeUserId) {
      loadedUserIdRef.current = null;
      setForm(null);
      setExtractionReview(null);
      return;
    }

    if (loadedUserIdRef.current && loadedUserIdRef.current !== activeUserId) {
      loadedUserIdRef.current = null;
      setForm(null);
      setExtractionReview(null);
      setUploadError(null);
      setSaveError(null);
    }

    if (data?.profile && data.profile.userId === activeUserId && (form === null || loadedUserIdRef.current !== activeUserId)) {
      loadedUserIdRef.current = activeUserId;
      setForm(profileToForm(data.profile));
    }
  }, [data, form, user?.id]);

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append('resume', file);
      return apiRequest<ResumeExtractionResult>('/profile/resume', {
        method: 'POST',
        body: fd,
      });
    },
    onSuccess: (result) => {
      setUploadError(null);
      setExtractionReview(result);
      setForm((prev) => {
        if (!prev) return prev;
        const ex = result.extracted;
        const mergedSkills = Array.from(new Set([...prev.skills, ...ex.skills]));
        const mergedInterests = Array.from(new Set([...prev.interests, ...ex.interests]));
        const nextEducation =
          ex.education.length > 0
            ? ex.education.map((ed) => ({
                institution: ed.institution ?? '',
                degree: ed.degree ?? '',
                field: ed.field ?? '',
                startYear: ed.startYear ?? null,
                graduationYear: ed.graduationYear ?? null,
              }))
            : prev.education;
        const primaryEdu = nextEducation[0];
        return {
          ...prev,
          phone: ex.phone ?? prev.phone,
          currentLocation: ex.currentLocation ?? prev.currentLocation,
          college: primaryEdu?.institution || ex.college || prev.college,
          degree: primaryEdu?.degree || ex.degree || prev.degree,
          graduationYear: primaryEdu?.graduationYear
            ? String(primaryEdu.graduationYear)
            : ex.graduationYear
              ? String(ex.graduationYear)
              : prev.graduationYear,
          education: nextEducation,
          currentRole: ex.currentRole ?? prev.currentRole,
          summary: ex.summary ?? prev.summary,
          skills: mergedSkills,
          interests: mergedInterests,
          pastCompanies: ex.pastCompanies.length > 0 ? ex.pastCompanies : prev.pastCompanies,
          projects: (() => {
            if (ex.projects.length === 0) return prev.projects;
            const extractedNames = new Set(
              ex.projects.map((proj) => proj.name.trim().toLowerCase()).filter(Boolean),
            );
            const preservedManual = prev.projects.filter((proj) => {
              const key = proj.name.trim().toLowerCase();
              return key.length > 0 && !extractedNames.has(key);
            });
            return [...ex.projects, ...preservedManual].slice(0, 20);
          })(),
          linkedinUrl: ex.linkedinUrl ?? prev.linkedinUrl,
          githubUrl: ex.githubUrl ?? prev.githubUrl,
          portfolioUrl: ex.portfolioUrl ?? prev.portfolioUrl,
        };
      });
      void queryClient.invalidateQueries({ queryKey: ['candidate-profile'] });
      toast({
        title: 'Resume extracted for review',
        description: `Found ${result.extracted.skills.length} skills. Please verify highlighted fields before saving.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Failed to process resume PDF.';
      setUploadError(msg);
      toast({ title: 'Resume upload failed', description: msg, variant: 'error' });
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: UpdateCandidateProfileInput) => {
      return apiRequest<{ profile: CandidateProfileDTO }>('/profile', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async (res) => {
      setSaveError(null);
      setForm(profileToForm(res.profile));
      setExtractionReview(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['candidate-profile'] }),
        refreshUser(),
      ]);
      toast({
        title: 'Candidate profile saved',
        description: `Profile completeness is now ${res.profile.completenessScore}%.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Could not save profile changes.';
      setSaveError(msg);
      toast({ title: 'Save failed', description: msg, variant: 'error' });
    },
  });

  function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setUploadError(null);

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Only PDF (.pdf) resume files are supported.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('File exceeds the 5 MB limit. Please upload a smaller PDF.');
      return;
    }
    uploadMutation.mutate(file);
  }

  function buildPayload(markOnboarded: boolean): UpdateCandidateProfileInput {
    if (!form) return {};
    const gradYearNum = form.graduationYear.trim() ? Number(form.graduationYear.trim()) : null;
    const expNum = form.yearsOfExperience.trim() ? Number(form.yearsOfExperience.trim()) : null;
    const validEducation = form.education
      .map((ed) => ({
        institution: ed.institution.trim(),
        degree: ed.degree.trim(),
        field: ed.field.trim(),
        startYear: ed.startYear ?? null,
        graduationYear: ed.graduationYear ?? null,
      }))
      .filter((ed) => ed.institution.length > 0 || ed.degree.length > 0);
    const primaryEdu = validEducation[0];

    return {
      fullName: form.fullName.trim(),
      phone: form.phone.trim() || null,
      currentLocation: form.currentLocation.trim() || null,
      college: primaryEdu?.institution || form.college.trim() || null,
      degree: primaryEdu?.degree || form.degree.trim() || null,
      graduationYear:
        primaryEdu?.graduationYear ??
        (gradYearNum && !Number.isNaN(gradYearNum) ? gradYearNum : null),
      education: validEducation,
      currentRole: form.currentRole.trim() || null,
      yearsOfExperience: expNum !== null && !Number.isNaN(expNum) ? expNum : null,
      summary: form.summary.trim() || null,
      skills: form.skills,
      interests: form.interests,
      preferredSectors: form.preferredSectors,
      preferredLocations: form.preferredLocations,
      targetRoles: form.targetRoles,
      pastCompanies: form.pastCompanies.filter((c) => c.company.trim().length > 0),
      projects: form.projects
        .filter((p) => p.name.trim().length > 0)
        .map((p) => ({
          ...p,
          techStack: p.techStack.map((t) => t.trim()).filter(Boolean),
          highlights: (p.highlights ?? []).map((h) => h.trim()).filter(Boolean),
        })),
      linkedinUrl: form.linkedinUrl.trim() || null,
      githubUrl: form.githubUrl.trim() || null,
      portfolioUrl: form.portfolioUrl.trim() || null,
      ...(markOnboarded ? { onboardingCompleted: true } : {}),
    };
  }

  async function handleSave(e: React.FormEvent, continueNext = false) {
    e.preventDefault();
    if (!form) return;
    setSaveError(null);

    const payload = buildPayload(true);
    try {
      await saveMutation.mutateAsync(payload);
      if (continueNext) {
        navigate('/app/for-you');
      }
    } catch {
      // Error already surfaced via mutation onError
    }
  }

  if (isLoading || !form) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Could not load candidate profile</CardTitle>
          <CardDescription>Check that the backend API and PostgreSQL are running.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const profile = data.profile;
  const reviewSet = new Set(extractionReview?.needsReviewFields ?? []);
  const stepStatus = {
    uploaded: Boolean(data.latestResume || extractionReview),
    reviewed: Boolean(profile.onboardingCompleted),
  };

  return (
    <div className="space-y-6">
      {/* Header & Onboarding Progress */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Candidate Background &amp; Resume Intelligence
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload your PDF resume, verify extracted facts, and save your profile for founder
            matching.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5 shadow-subtle">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Profile Completeness
            </p>
            <p className="text-lg font-semibold text-foreground">{profile.completenessScore}%</p>
          </div>
          <div className="h-2 w-24 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all duration-300"
              style={{ width: `${profile.completenessScore}%` }}
            />
          </div>
        </div>
      </div>

      {/* 3-Step Onboarding Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
            {stepStatus.uploaded ? <CheckCircle2 className="h-4 w-4 text-primary" /> : '1'}
          </span>
          <div>
            <p className="text-xs font-semibold">Upload PDF Resume</p>
            <p className="text-[11px] text-muted-foreground">Local extraction, zero external keys</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
            {extractionReview ? <Sparkles className="h-3.5 w-3.5 text-primary" /> : '2'}
          </span>
          <div>
            <p className="text-xs font-semibold">Review &amp; Correct Facts</p>
            <p className="text-[11px] text-muted-foreground">Low-confidence fields flagged cleanly</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
            {stepStatus.reviewed ? <CheckCircle2 className="h-4 w-4 text-primary" /> : '3'}
          </span>
          <div>
            <p className="text-xs font-semibold">Save &amp; Continue</p>
            <p className="text-[11px] text-muted-foreground">Persists securely to PostgreSQL</p>
          </div>
        </div>
      </div>

      {/* Resume Upload Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary" />
                Resume Upload (PDF)
              </CardTitle>
              <CardDescription>
                Parsed locally inside the API (max 5 MB). Never exposed publicly or fabricated.
              </CardDescription>
            </div>
            {data.latestResume && (
              <Badge variant="primary">
                Latest: {data.latestResume.fileName} ({formatDate(data.latestResume.createdAt)})
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleFileSelected(e.dataTransfer.files[0]);
            }}
            className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors ${
              dragActive
                ? 'border-primary bg-accent/50'
                : 'border-border bg-muted/20 hover:border-primary/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-accent text-primary">
              <Upload className="h-5 w-5" />
            </div>
            {uploadMutation.isPending ? (
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  Processing PDF &amp; extracting structured background...
                </p>
                <p className="text-xs text-muted-foreground">
                  Validating signature, parsing education, companies, skills, and projects locally.
                </p>
              </div>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground">
                  Drag and drop your PDF resume here, or browse
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  PDF format only • Up to 5 MB • Extracted fields load below for your review
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose PDF File
                </Button>
              </>
            )}
          </div>

          {uploadError && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {extractionReview && (
            <div className="rounded-lg border border-primary/25 bg-accent/40 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-foreground">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <span>Extracted from {extractionReview.fileName} — Ready for Review</span>
                </div>
                <Badge variant="primary">
                  Method:{' '}
                  {extractionReview.extractionMethod === 'OLLAMA_HYBRID'
                    ? 'Deterministic + Ollama'
                    : 'Deterministic Local'}
                </Badge>
              </div>

              {extractionReview.warnings.length > 0 && (
                <div className="mt-2 rounded border border-amber-200 bg-amber-50 p-2 text-amber-900">
                  {extractionReview.warnings.join(' ')}
                </div>
              )}

              <p className="mt-2 text-muted-foreground">
                We pre-filled the form below from your resume without inventing missing fields.
                {extractionReview.needsReviewFields.length > 0 && (
                  <>
                    {' '}
                    Fields marked{' '}
                    <span className="font-medium text-amber-800">Needs Review</span> were not
                    detected with high confidence—please fill or verify them before saving.
                  </>
                )}
              </p>

              {Object.keys(extractionReview.fieldConfidence).length > 0 && (
                <div className="mt-3 grid gap-1.5 rounded-md border border-border/70 bg-card/80 p-2.5 sm:grid-cols-2">
                  {Object.entries(extractionReview.fieldConfidence).map(([field, confidence]) => {
                    const evidence = extractionReview.fieldEvidence?.[field];
                    return (
                      <div key={field} className="flex flex-col gap-0.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-foreground">{field}</span>
                          <Badge
                            variant={
                              confidence === 'HIGH'
                                ? 'success'
                                : confidence === 'MEDIUM'
                                  ? 'primary'
                                  : 'warning'
                            }
                          >
                            {confidence === 'LOW' ? 'Needs Review' : confidence}
                          </Badge>
                        </div>
                        {evidence && (
                          <span className="truncate text-muted-foreground" title={evidence}>
                            {evidence}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Editable Candidate Profile Form */}
      <form onSubmit={(e) => void handleSave(e, false)} className="space-y-6">
        {saveError && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive">
            {saveError}
          </div>
        )}

        {/* Identity & Contact */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-4 w-4 text-primary" />
              Identity &amp; Contact
            </CardTitle>
            <CardDescription>
              Your core contact details and locked account email.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Full name"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <Input
              label="Account email (Test-Send Recipient)"
              type="email"
              value={profile.email}
              disabled
              hint="Primary login email & locked recipient for all self-only test emails"
            />
            <Input
              label="Phone (optional)"
              placeholder="+91 98765 43210"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              hint={reviewSet.has('phone') ? 'Needs Review: not detected in resume' : undefined}
            />
            <Input
              label="Current location"
              placeholder="Bengaluru, India"
              value={form.currentLocation}
              onChange={(e) => setForm({ ...form, currentLocation: e.target.value })}
              hint={
                reviewSet.has('currentLocation')
                  ? 'Needs Review: confirm your current city'
                  : undefined
              }
            />
          </CardContent>
        </Card>

        {/* Education */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <GraduationCap className="h-4 w-4 text-primary" />
                  Education
                </CardTitle>
                <CardDescription>Used for alumni and academic background overlap.</CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setForm({
                    ...form,
                    education: [
                      ...form.education,
                      {
                        institution: '',
                        degree: '',
                        field: '',
                        startYear: null,
                        graduationYear: null,
                      },
                    ],
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Education
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {form.education.length === 0 ? (
              <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                No education entries added yet. Upload a resume or click Add Education to enter
                your college, degree, and specialization.
              </p>
            ) : (
              <div className="space-y-3">
                {form.education.map((edu, idx) => (
                  <div
                    key={idx}
                    className="grid gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-2"
                  >
                    <Input
                      label="College / University"
                      placeholder="Indian Institute of Information Technology Nagpur"
                      value={edu.institution}
                      onChange={(e) => {
                        const next = [...form.education];
                        next[idx] = { ...edu, institution: e.target.value };
                        setForm({
                          ...form,
                          education: next,
                          ...(idx === 0 ? { college: e.target.value } : {}),
                        });
                      }}
                      hint={
                        idx === 0 && reviewSet.has('college')
                          ? 'Needs Review: verify institution'
                          : undefined
                      }
                    />
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <Input
                          label="Degree"
                          placeholder="Bachelor of Technology (B.Tech)"
                          value={edu.degree}
                          onChange={(e) => {
                            const next = [...form.education];
                            next[idx] = { ...edu, degree: e.target.value };
                            setForm({
                              ...form,
                              education: next,
                              ...(idx === 0 ? { degree: e.target.value } : {}),
                            });
                          }}
                          hint={
                            idx === 0 && reviewSet.has('degree')
                              ? 'Needs Review: verify degree'
                              : undefined
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remove education"
                        onClick={() => {
                          const next = form.education.filter((_, i) => i !== idx);
                          setForm({
                            ...form,
                            education: next,
                            college: next[0]?.institution ?? '',
                            degree: next[0]?.degree ?? '',
                            graduationYear: next[0]?.graduationYear
                              ? String(next[0].graduationYear)
                              : '',
                          });
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </div>
                    <Input
                      label="Field of study"
                      placeholder="Computer Science and Engineering"
                      value={edu.field}
                      onChange={(e) => {
                        const next = [...form.education];
                        next[idx] = { ...edu, field: e.target.value };
                        setForm({ ...form, education: next });
                      }}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Start year"
                        type="number"
                        min={1970}
                        max={2035}
                        placeholder="2023"
                        value={edu.startYear ?? ''}
                        onChange={(e) => {
                          const val = e.target.value.trim() ? Number(e.target.value) : null;
                          const next = [...form.education];
                          next[idx] = {
                            ...edu,
                            startYear: val !== null && !Number.isNaN(val) ? val : null,
                          };
                          setForm({ ...form, education: next });
                        }}
                      />
                      <Input
                        label="Graduation year"
                        type="number"
                        min={1970}
                        max={2035}
                        placeholder="2027"
                        value={edu.graduationYear ?? ''}
                        onChange={(e) => {
                          const val = e.target.value.trim() ? Number(e.target.value) : null;
                          const parsed = val !== null && !Number.isNaN(val) ? val : null;
                          const next = [...form.education];
                          next[idx] = { ...edu, graduationYear: parsed };
                          setForm({
                            ...form,
                            education: next,
                            ...(idx === 0
                              ? { graduationYear: parsed !== null ? String(parsed) : '' }
                              : {}),
                          });
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Professional Background */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-primary" />
              Experience &amp; Summary
            </CardTitle>
            <CardDescription>
              Your current role, years of experience, and past companies/internships.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Current role"
                placeholder="Final-year CS Student / Full-Stack Intern"
                value={form.currentRole}
                onChange={(e) => setForm({ ...form, currentRole: e.target.value })}
                hint={
                  reviewSet.has('currentRole')
                    ? 'Needs Review: add current role or student status if applicable'
                    : undefined
                }
              />
              <Input
                label="Years of experience"
                type="number"
                step="0.5"
                min={0}
                max={40}
                placeholder="1.5"
                value={form.yearsOfExperience}
                onChange={(e) => setForm({ ...form, yearsOfExperience: e.target.value })}
                hint={
                  reviewSet.has('yearsOfExperience')
                    ? 'Needs Review: enter total experience years if applicable'
                    : undefined
                }
              />
            </div>

            <div>
              <Textarea
                label="Professional summary"
                placeholder="Summarize what you have built, your strengths, and the type of startup problems you want to work on."
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
              />
              {reviewSet.has('summary') && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Needs Review: no summary section detected in resume — add a 2-sentence overview.
                </p>
              )}
            </div>

            {/* Past Companies list */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Past companies &amp; internships
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setForm({
                      ...form,
                      pastCompanies: [
                        ...form.pastCompanies,
                        { company: '', role: '', duration: '', highlights: '' },
                      ],
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Experience
                </Button>
              </div>

              {form.pastCompanies.length === 0 ? (
                <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                  No past companies added yet. Add internships, full-time roles, or skip if fresh
                  grad.
                </p>
              ) : (
                <div className="space-y-3">
                  {form.pastCompanies.map((item, idx) => (
                    <div
                      key={idx}
                      className="grid gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-3"
                    >
                      <Input
                        label="Company"
                        placeholder="Startup or company name"
                        value={item.company}
                        onChange={(e) => {
                          const next = [...form.pastCompanies];
                          next[idx] = { ...item, company: e.target.value };
                          setForm({ ...form, pastCompanies: next });
                        }}
                      />
                      <Input
                        label="Role"
                        placeholder="Software Engineering Intern"
                        value={item.role}
                        onChange={(e) => {
                          const next = [...form.pastCompanies];
                          next[idx] = { ...item, role: e.target.value };
                          setForm({ ...form, pastCompanies: next });
                        }}
                      />
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <Input
                            label="Duration"
                            placeholder="May 2025 – Aug 2025"
                            value={item.duration}
                            onChange={(e) => {
                              const next = [...form.pastCompanies];
                              next[idx] = { ...item, duration: e.target.value };
                              setForm({ ...form, pastCompanies: next });
                            }}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Remove company"
                          onClick={() =>
                            setForm({
                              ...form,
                              pastCompanies: form.pastCompanies.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </div>
                      <div className="sm:col-span-3">
                        <Textarea
                          label="Highlights / impact"
                          placeholder="Key engineering contributions, metrics, or systems shipped"
                          value={item.highlights}
                          onChange={(e) => {
                            const next = [...form.pastCompanies];
                            next[idx] = { ...item, highlights: e.target.value };
                            setForm({ ...form, pastCompanies: next });
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Projects */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <FolderGit2 className="h-4 w-4 text-primary" />
                  Projects
                </CardTitle>
                <CardDescription>
                  Concrete products or open-source work referenced in personalized outreach.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setForm({
                    ...form,
                    projects: [
                      ...form.projects,
                      { name: '', description: '', techStack: [], url: '' },
                    ],
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" />
                Add Project
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {form.projects.length === 0 ? (
              <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                No projects listed yet. Adding 1–2 shipped projects noticeably improves founder
                outreach quality.
              </p>
            ) : (
              <div className="space-y-3">
                {form.projects.map((proj, idx) => (
                  <div
                    key={idx}
                    className="grid gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-2"
                  >
                    <Input
                      label="Project name"
                      placeholder="Realtime Payment Reconciliation CLI"
                      value={proj.name}
                      onChange={(e) => {
                        const next = [...form.projects];
                        next[idx] = { ...proj, name: e.target.value };
                        setForm({ ...form, projects: next });
                      }}
                    />
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <Input
                          label="Link (optional)"
                          placeholder="https://github.com/..."
                          value={proj.url}
                          onChange={(e) => {
                            const next = [...form.projects];
                            next[idx] = { ...proj, url: e.target.value };
                            setForm({ ...form, projects: next });
                          }}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remove project"
                        onClick={() =>
                          setForm({
                            ...form,
                            projects: form.projects.filter((_, i) => i !== idx),
                          })
                        }
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        label="Description"
                        placeholder="What it does, metrics, or stack used"
                        value={proj.description}
                        onChange={(e) => {
                          const next = [...form.projects];
                          next[idx] = { ...proj, description: e.target.value };
                          setForm({ ...form, projects: next });
                        }}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        label="Tech stack (comma-separated)"
                        placeholder="Node.js, Express.js, PostgreSQL, React"
                        value={proj.techStack.join(', ')}
                        onChange={(e) => {
                          const next = [...form.projects];
                          next[idx] = {
                            ...proj,
                            techStack: e.target.value
                              .split(',')
                              .map((t) => t.trim())
                              .filter(Boolean),
                          };
                          setForm({ ...form, projects: next });
                        }}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Textarea
                        label="Highlights / bullets (one per line)"
                        placeholder="Architecture decisions, API reliability, metrics..."
                        value={(proj.highlights ?? []).join('\n')}
                        onChange={(e) => {
                          const next = [...form.projects];
                          next[idx] = {
                            ...proj,
                            highlights: e.target.value
                              .split(/\r?\n/)
                              .map((line) => line.trim())
                              .filter(Boolean),
                          };
                          setForm({ ...form, projects: next });
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Skills & Startup Preferences */}
        <Card>
          <CardHeader>
            <CardTitle>Skills &amp; Startup Preferences</CardTitle>
            <CardDescription>
              Used by the explainable matching engine to rank Indian startups and founders.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <TagInput
              label="Technical skills"
              values={form.skills}
              onChange={(skills) => setForm({ ...form, skills })}
              suggestions={SUGGESTED_SKILLS}
              needsReview={reviewSet.has('skills')}
              placeholder="e.g., TypeScript, React, PostgreSQL"
            />
            <TagInput
              label="Areas of interest"
              values={form.interests}
              onChange={(interests) => setForm({ ...form, interests })}
              suggestions={SUGGESTED_INTERESTS}
              needsReview={reviewSet.has('interests')}
              placeholder="e.g., AI & LLM Applications, Developer Tools"
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <TagInput
                label="Preferred industries"
                values={form.preferredSectors}
                onChange={(preferredSectors) => setForm({ ...form, preferredSectors })}
                suggestions={SUGGESTED_INDUSTRIES}
                placeholder="e.g., Fintech, SaaS"
              />
              <TagInput
                label="Preferred startup locations"
                values={form.preferredLocations}
                onChange={(preferredLocations) => setForm({ ...form, preferredLocations })}
                suggestions={SUGGESTED_LOCATIONS}
                placeholder="e.g., Bengaluru, Remote"
              />
            </div>
            <TagInput
              label="Preferred roles"
              values={form.targetRoles}
              onChange={(targetRoles) => setForm({ ...form, targetRoles })}
              suggestions={SUGGESTED_ROLES}
              placeholder="e.g., Founding Engineer, Full-Stack Intern"
            />
          </CardContent>
        </Card>

        {/* Links */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <LinkIcon className="h-4 w-4 text-primary" />
              Public Links
            </CardTitle>
            <CardDescription>Optional URLs included when drafting cold outreach.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <Input
              label="LinkedIn URL"
              placeholder="https://linkedin.com/in/..."
              value={form.linkedinUrl}
              onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })}
            />
            <Input
              label="GitHub URL"
              placeholder="https://github.com/..."
              value={form.githubUrl}
              onChange={(e) => setForm({ ...form, githubUrl: e.target.value })}
            />
            <Input
              label="Portfolio URL"
              placeholder="https://yoursite.dev"
              value={form.portfolioUrl}
              onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })}
            />
          </CardContent>
        </Card>

        {/* Sticky Save Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 shadow-subtle">
          <p className="text-xs text-muted-foreground">
            Last updated: {formatDate(profile.updatedAt)} • All edits persist to PostgreSQL.
          </p>
          <div className="flex items-center gap-3">
            <Button type="submit" variant="outline" loading={saveMutation.isPending}>
              Save Profile
            </Button>
            <Button
              type="button"
              loading={saveMutation.isPending}
              onClick={(e) => void handleSave(e, true)}
            >
              Save &amp; Continue
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

