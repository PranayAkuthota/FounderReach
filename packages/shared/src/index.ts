import { z } from 'zod';

export const DataConfidenceSchema = z.enum(['PUBLIC', 'INFERRED', 'VERIFIED', 'UNKNOWN']);
export type DataConfidence = z.infer<typeof DataConfidenceSchema>;

export const EmailVerificationStatusSchema = z.enum([
  'UNCHECKED',
  'MX_VALID',
  'MX_INVALID',
  'PATTERN_INFERRED',
  'VERIFIED',
  'UNKNOWN',
]);
export type EmailVerificationStatus = z.infer<typeof EmailVerificationStatusSchema>;

export const OutreachStageSchema = z.enum([
  'SAVED',
  'DRAFTED',
  'READY_TO_SEND',
  'TEST_SENT',
  'CONTACTED',
  'REPLIED',
  'INTERESTED',
  'NOT_INTERESTED',
  'FOLLOW_UP_NEEDED',
  'MEETING_SCHEDULED',
  'ARCHIVED',
]);
export type OutreachStage = z.infer<typeof OutreachStageSchema>;

export const PIPELINE_STAGES: OutreachStage[] = [
  'DRAFTED',
  'READY_TO_SEND',
  'TEST_SENT',
  'REPLIED',
  'INTERESTED',
  'NOT_INTERESTED',
  'FOLLOW_UP_NEEDED',
  'ARCHIVED',
];

export const StartupStageSchema = z.enum([
  'PRE_SEED',
  'SEED',
  'SERIES_A',
  'SERIES_B_PLUS',
  'BOOTSTRAPPED',
  'UNKNOWN',
]);
export type StartupStage = z.infer<typeof StartupStageSchema>;

export const ContactConfidenceSchema = z.enum([
  'PUBLICLY_LISTED',
  'INFERRED',
  'DOMAIN_VERIFIED',
  'MAILBOX_VERIFIED',
  'UNKNOWN',
]);
export type ContactConfidence = z.infer<typeof ContactConfidenceSchema>;

export const CONTACT_CONFIDENCE_LABELS: Record<ContactConfidence, string> = {
  PUBLICLY_LISTED: 'Publicly Listed',
  INFERRED: 'Inferred (Pattern)',
  DOMAIN_VERIFIED: 'Domain Verified (MX Only)',
  MAILBOX_VERIFIED: 'Mailbox Verified',
  UNKNOWN: 'Unknown',
};

export const EmailToneSchema = z.enum([
  'CONCISE_DIRECT',
  'PROFESSIONAL_NATURAL',
  'WARM_CONVERSATIONAL',
]);
export type EmailTone = z.infer<typeof EmailToneSchema>;

export const EmailPurposeSchema = z.enum([
  'INTERNSHIP',
  'FULLSTACK',
  'BACKEND',
  'AIML',
  'GENERAL_INTRO',
]);
export type EmailPurpose = z.infer<typeof EmailPurposeSchema>;

export const EmailLengthSchema = z.enum(['SHORT', 'MEDIUM']);
export type EmailLength = z.infer<typeof EmailLengthSchema>;

export const EMAIL_TONE_LABELS: Record<EmailTone, string> = {
  CONCISE_DIRECT: 'Concise & Direct',
  PROFESSIONAL_NATURAL: 'Professional & Natural',
  WARM_CONVERSATIONAL: 'Warm & Conversational',
};

export const EMAIL_PURPOSE_LABELS: Record<EmailPurpose, string> = {
  INTERNSHIP: 'Internship Opportunity',
  FULLSTACK: 'Full-Stack Engineering',
  BACKEND: 'Backend Engineering',
  AIML: 'AI/ML Engineering',
  GENERAL_INTRO: 'General Introduction',
};

export const EMAIL_LENGTH_LABELS: Record<EmailLength, string> = {
  SHORT: 'Short (80–115 words)',
  MEDIUM: 'Medium (115–155 words)',
};

export const CONFIDENCE_LABELS: Record<DataConfidence, string> = {
  PUBLIC: 'Publicly Sourced',
  INFERRED: 'Inferred',
  VERIFIED: 'Verified',
  UNKNOWN: 'Unknown',
};

export const OUTREACH_STAGE_LABELS: Record<OutreachStage, string> = {
  SAVED: 'Saved',
  DRAFTED: 'Draft',
  READY_TO_SEND: 'Ready to Send',
  TEST_SENT: 'Test Sent',
  CONTACTED: 'Contacted',
  REPLIED: 'Replied',
  INTERESTED: 'Interested',
  NOT_INTERESTED: 'Not Interested',
  FOLLOW_UP_NEEDED: 'Follow-up Needed',
  MEETING_SCHEDULED: 'Meeting Scheduled',
  ARCHIVED: 'Archived',
};

export const STARTUP_STAGE_LABELS: Record<StartupStage, string> = {
  PRE_SEED: 'Pre-Seed',
  SEED: 'Seed',
  SERIES_A: 'Series A',
  SERIES_B_PLUS: 'Series B+',
  BOOTSTRAPPED: 'Bootstrapped',
  UNKNOWN: 'Unknown',
};

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  database: {
    connected: boolean;
    message?: string;
  };
  capabilities: {
    safeTestSendOnly: boolean;
    smtpConfigured: boolean;
    brevoConfigured?: boolean;
    resendConfigured?: boolean;
    emailProvider?: 'BREVO' | 'RESEND' | 'SMTP' | 'LOCAL_PREVIEW';
    ollamaConfigured: boolean;
  };
}

// ==========================================
// Milestone 1: Auth, Candidate Profile & Resume Schemas
// ==========================================

export const RegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const EducationItemSchema = z.object({
  institution: z.string().trim().min(1).max(160),
  degree: z.string().trim().max(120).optional().default(''),
  field: z.string().trim().max(120).optional().default(''),
  startYear: z.number().int().min(1970).max(2035).nullable().optional(),
  graduationYear: z.number().int().min(1970).max(2035).nullable().optional(),
});
export type EducationItem = z.infer<typeof EducationItemSchema>;

export const PastCompanyItemSchema = z.object({
  company: z.string().trim().min(1).max(160),
  role: z.string().trim().max(120).optional().default(''),
  duration: z.string().trim().max(80).optional().default(''),
  highlights: z.string().trim().max(1500).optional().default(''),
});
export type PastCompanyItem = z.infer<typeof PastCompanyItemSchema>;

export const ProjectItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1500).optional().default(''),
  techStack: z.array(z.string().trim().max(60)).optional().default([]),
  url: z.string().trim().max(300).optional().default(''),
  highlights: z.array(z.string().trim().max(400)).optional(),
});
export type ProjectItem = z.infer<typeof ProjectItemSchema>;

const optionalUrlSchema = z
  .string()
  .trim()
  .max(300)
  .refine((val) => val === '' || /^https?:\/\/.+/i.test(val), {
    message: 'URL must start with http:// or https://',
  })
  .nullable()
  .optional();

export const UpdateCandidateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120).optional(),
  testEmail: z.string().trim().email('Enter a valid email address').toLowerCase().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  currentLocation: z.string().trim().max(120).nullable().optional(),
  college: z.string().trim().max(160).nullable().optional(),
  degree: z.string().trim().max(120).nullable().optional(),
  graduationYear: z.number().int().min(1970).max(2035).nullable().optional(),
  currentRole: z.string().trim().max(120).nullable().optional(),
  yearsOfExperience: z.number().min(0).max(50).nullable().optional(),
  headline: z.string().trim().max(200).nullable().optional(),
  summary: z.string().trim().max(2000).nullable().optional(),
  education: z.array(EducationItemSchema).max(10).optional(),
  pastCompanies: z.array(PastCompanyItemSchema).max(20).optional(),
  projects: z.array(ProjectItemSchema).max(20).optional(),
  skills: z.array(z.string().trim().min(1).max(60)).max(60).optional(),
  interests: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  targetRoles: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  preferredSectors: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  preferredStages: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  preferredLocations: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  linkedinUrl: optionalUrlSchema,
  githubUrl: optionalUrlSchema,
  portfolioUrl: optionalUrlSchema,
  onboardingCompleted: z.boolean().optional(),
});
export type UpdateCandidateProfileInput = z.infer<typeof UpdateCandidateProfileSchema>;

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  testEmail: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  createdAt: string;
}

export const VerifyEmailSchema = z.object({
  token: z.string().trim().min(16, 'Verification token is required').max(256),
});
export type VerifyEmailInput = z.infer<typeof VerifyEmailSchema>;

export interface SendVerificationResponse {
  sent: boolean;
  alreadyVerified?: boolean;
  transportMode: 'BREVO' | 'RESEND' | 'LOCAL_PREVIEW' | 'NONE';
  email: string;
  expiresAt: string | null;
  messageId?: string | null;
  deliveryStatus?: string;
  summary: string;
}

export interface CandidateProfileDTO {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  testEmail: string;
  phone: string | null;
  currentLocation: string | null;
  college: string | null;
  degree: string | null;
  graduationYear: number | null;
  currentRole: string | null;
  yearsOfExperience: number | null;
  headline: string | null;
  summary: string | null;
  education: EducationItem[];
  pastCompanies: PastCompanyItem[];
  projects: ProjectItem[];
  skills: Array<{
    id: string;
    name: string;
    category: string;
    source: string;
  }>;
  interests: string[];
  targetRoles: string[];
  preferredSectors: string[];
  preferredStages: string[];
  preferredLocations: string[];
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  completenessScore: number;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export type FieldExtractionConfidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface ResumeExtractionResult {
  resumeId: string;
  fileName: string;
  fileSizeBytes: number;
  extractionMethod: 'DETERMINISTIC' | 'OLLAMA_HYBRID';
  createdAt: string;
  extracted: {
    email: string | null;
    phone: string | null;
    currentLocation: string | null;
    college: string | null;
    degree: string | null;
    graduationYear: number | null;
    currentRole: string | null;
    yearsOfExperience: number | null;
    summary: string | null;
    education: EducationItem[];
    pastCompanies: PastCompanyItem[];
    projects: ProjectItem[];
    skills: string[];
    interests: string[];
    linkedinUrl: string | null;
    githubUrl: string | null;
    portfolioUrl: string | null;
  };
  fieldConfidence: Record<string, FieldExtractionConfidence>;
  fieldEvidence?: Record<string, string>;
  needsReviewFields: string[];
  warnings: string[];
}

// ==========================================
// Milestone 2: Indian Startup & Founder Discovery Schemas
// ==========================================

export const StartupQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  sector: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  stage: StartupStageSchema.optional(),
  sort: z.enum(['name_asc', 'name_desc', 'founded_desc', 'founders_desc']).optional().default('name_asc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(18),
});
export type StartupQueryInput = z.infer<typeof StartupQuerySchema>;

export const FounderQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  sector: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  role: z.string().trim().max(80).optional(),
  emailConfidence: ContactConfidenceSchema.optional(),
  sort: z.enum(['name_asc', 'name_desc', 'startup_asc']).optional().default('name_asc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(18),
});
export type FounderQueryInput = z.infer<typeof FounderQuerySchema>;

export interface FounderContactDTO {
  id: string;
  domain: string;
  email: string | null;
  patternUsed: string | null;
  discoveryMethod: string;
  isPubliclyListed: boolean;
  sourceUrl: string | null;
  confidence: DataConfidence;
  emailConfidence: ContactConfidence;
  verificationStatus: EmailVerificationStatus;
  mxValid: boolean | null;
  verifiedAt: string | null;
  isPrimary: boolean;
  verifications: Array<{
    id: string;
    method: string;
    mxValid: boolean | null;
    mxRecords: Array<{ exchange: string; priority: number }>;
    mailProvider: string | null;
    isRoleAccount: boolean;
    notes: string;
    checkedAt: string;
  }>;
}

export interface FounderSummaryDTO {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  roleTitle: string;
  bioSummary: string;
  educationSummary: string | null;
  almaMaters: string[];
  priorCompanies: string[];
  expertiseTags: string[];
  linkedinUrl: string | null;
  xUrl: string | null;
  githubUrl: string | null;
  personalSiteUrl: string | null;
  confidence: DataConfidence;
  startup: {
    id: string;
    name: string;
    slug: string;
    domain: string;
    sector: string;
    stage: StartupStage;
    hqCity: string;
    websiteUrl: string;
  };
  primaryContact: FounderContactDTO | null;
  sourcesCount: number;
}

export interface FounderResearchInsightsDTO {
  confidenceExplanation: string;
  verificationRuleSummary: string;
  lastCheckedAt: string | null;
  missingInfo: string[];
  researchSuggestions: string[];
  suggestedNextAction: string;
}

export interface FounderDetailDTO extends FounderSummaryDTO {
  experiences: Array<{
    id: string;
    organization: string;
    title: string;
    startYear: number | null;
    endYear: number | null;
    isCurrent: boolean;
    highlights: string | null;
    confidence: DataConfidence;
    sourceUrl: string | null;
  }>;
  sources: Array<{
    id: string;
    sourceType: string;
    label: string;
    url: string;
    capturedAt: string;
    notes: string | null;
  }>;
  contacts: FounderContactDTO[];
  startupFull: StartupSummaryDTO;
  researchInsights: FounderResearchInsightsDTO;
}

export interface StartupSummaryDTO {
  id: string;
  name: string;
  slug: string;
  domain: string;
  websiteUrl: string;
  tagline: string;
  description: string;
  sector: string;
  subSectors: string[];
  stage: StartupStage;
  fundingInfo: string | null;
  hqCity: string;
  indiaPresence: string;
  foundedYear: number | null;
  teamSizeRange: string | null;
  techStack: string[];
  hiringRoles: string[];
  careersUrl: string | null;
  linkedinUrl: string | null;
  whyWorkHere: string;
  sourceUrl: string;
  sourceUrls: string[];
  capturedAt: string;
  lastVerifiedAt: string;
  confidence: DataConfidence;
  founders: Array<{
    id: string;
    fullName: string;
    roleTitle: string;
    linkedinUrl: string | null;
    primaryContactConfidence: ContactConfidence;
    primaryEmail: string | null;
  }>;
}

export interface StartupDetailDTO extends StartupSummaryDTO {
  foundersDetailed: FounderSummaryDTO[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface DatabaseStatsDTO {
  totalStartups: number;
  totalFounders: number;
  totalContacts: number;
  publiclyListedEmails: number;
  inferredContacts: number;
  domainVerifiedContacts: number;
  mailboxVerifiedContacts: number;
  unknownContacts: number;
  lastVerifiedAt: string | null;
  byIndustry: Array<{ sector: string; count: number }>;
  byLocation: Array<{ city: string; count: number }>;
  byStage: Array<{ stage: string; count: number }>;
  byContactConfidence: Array<{ confidence: ContactConfidence; label: string; count: number }>;
}

// ==========================================
// Milestone 3: Explainable Matching & Recommendation Schemas
// ==========================================

export const MatchCategorySchema = z.enum([
  'STRONG_MATCH',
  'GOOD_MATCH',
  'POTENTIAL_MATCH',
  'LOW_INFORMATION',
]);
export type MatchCategory = z.infer<typeof MatchCategorySchema>;

export const MATCH_CATEGORY_LABELS: Record<MatchCategory, string> = {
  STRONG_MATCH: 'Strong Match',
  GOOD_MATCH: 'Good Match',
  POTENTIAL_MATCH: 'Potential Match',
  LOW_INFORMATION: 'Low Information',
};

export interface MatchWeights {
  skills: number;
  industry: number;
  role: number;
  experience: number;
  location: number;
  education: number;
}

export const DEFAULT_MATCH_WEIGHTS: MatchWeights = {
  skills: 0.3,
  industry: 0.2,
  role: 0.2,
  experience: 0.15,
  location: 0.1,
  education: 0.05,
};

export const DEFAULT_MATCH_THRESHOLDS = {
  strongMatchMinScore: 68,
  goodMatchMinScore: 46,
  minConfidenceForHighTier: 45,
};

export const MatchQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  sector: z.string().trim().max(80).optional(),
  location: z.string().trim().max(80).optional(),
  stage: StartupStageSchema.optional(),
  role: z.string().trim().max(80).optional(),
  category: MatchCategorySchema.optional(),
  savedOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  sort: z.enum(['score_desc', 'confidence_desc', 'startup_asc']).optional().default('score_desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});
export type MatchQueryInput = z.infer<typeof MatchQuerySchema>;

export const ToggleMatchSaveSchema = z.object({
  isSaved: z.boolean(),
});

export interface DimensionBreakdown {
  key: keyof MatchWeights;
  label: string;
  weightPercent: number;
  rawScore: number; // 0 to 1
  weightedPoints: number;
  maxPoints: number;
  matchedItems: string[];
  relatedItems: string[];
  missingNotes: string[];
}

export interface SharedEvidenceItem {
  type: 'EXACT_SKILL' | 'RELATED_SKILL' | 'INDUSTRY' | 'ROLE' | 'PROJECT' | 'COMPANY' | 'LOCATION' | 'EDUCATION';
  label: string;
  candidateFact: string;
  founderFact: string;
  isExact: boolean;
}

export interface MatchScoreBreakdownDTO {
  dimensions: DimensionBreakdown[];
  matchedSkillsExact: string[];
  matchedSkillsRelated: string[];
  matchedIndustries: string[];
  relevantProjects: string[];
  roleAlignmentNote: string | null;
  locationMatchNote: string | null;
  sharedBackgroundNote: string | null;
}

export interface MatchDTO {
  id: string;
  founderId: string;
  score: number;
  confidenceScore: number;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  category: MatchCategory;
  reasons: string[];
  scoreBreakdown: MatchScoreBreakdownDTO;
  sharedEvidence: SharedEvidenceItem[];
  missingInfo: string[];
  isSaved: boolean;
  savedAt: string | null;
  computedAt: string;
  founder: FounderSummaryDTO;
}

export interface MatchStatsDTO {
  totalMatches: number;
  savedCount: number;
  averageScore: number;
  averageConfidence: number;
  profileCompleteness: number;
  byCategory: Array<{ category: MatchCategory; label: string; count: number }>;
  topSectors: Array<{ sector: string; count: number; avgScore: number }>;
}

// ==========================================
// Milestone 4: Personalized Email Studio & Safe Test-Send Schemas
// ==========================================

export const GenerateEmailSchema = z.object({
  founderId: z.string().uuid('Valid founderId is required'),
  matchId: z.string().uuid().optional(),
  purpose: EmailPurposeSchema.default('INTERNSHIP'),
  tone: EmailToneSchema.default('CONCISE_DIRECT'),
  length: EmailLengthSchema.default('SHORT'),
  useLocalAi: z.boolean().optional().default(true),
});
export type GenerateEmailInput = z.infer<typeof GenerateEmailSchema>;

export const UpdateEmailDraftSchema = z.object({
  subject: z.string().trim().min(3, 'Subject must be at least 3 characters').max(200).optional(),
  body: z.string().trim().min(20, 'Email body must be at least 20 characters').max(5000).optional(),
  purpose: EmailPurposeSchema.optional(),
  tone: EmailToneSchema.optional(),
  length: EmailLengthSchema.optional(),
});
export type UpdateEmailDraftInput = z.infer<typeof UpdateEmailDraftSchema>;

export const RegenerateEmailSchema = z.object({
  purpose: EmailPurposeSchema.optional(),
  tone: EmailToneSchema.optional(),
  length: EmailLengthSchema.optional(),
  useLocalAi: z.boolean().optional().default(true),
  confirmOverwrite: z.boolean().optional().default(false),
});
export type RegenerateEmailInput = z.infer<typeof RegenerateEmailSchema>;

export const TestSendEmailSchema = z.object({
  // Optional client field checked strictly by backend: any value != user.testEmail is explicitly rejected with 403
  recipientEmail: z.string().trim().email().optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});
export type TestSendEmailInput = z.infer<typeof TestSendEmailSchema>;

export const EmailListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(['ALL', 'DRAFT', 'TEST_SENT']).optional().default('ALL'),
  founderId: z.string().uuid().optional(),
});

export interface EmailExplanationDTO {
  candidateFactsUsed: string[];
  founderFactsUsed: string[];
  commonalities: string[];
  sourceReferences: Array<{ label: string; url: string }>;
  excludedFacts: string[];
  isConservativeFallback: boolean;
}

export interface EmailActivityDTO {
  id: string;
  draftId: string | null;
  founderId: string;
  type: string;
  recipientEmail: string | null;
  transportMode: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface EmailDraftDTO {
  id: string;
  founderId: string;
  matchId: string | null;
  purpose: EmailPurpose;
  tone: EmailTone;
  length: EmailLength;
  subject: string;
  body: string;
  wordCount: number;
  evidenceUsed: SharedEvidenceItem[];
  explanation: EmailExplanationDTO;
  generationMode: string;
  isEdited: boolean;
  lastTestSentAt: string | null;
  createdAt: string;
  updatedAt: string;
  founder: {
    id: string;
    fullName: string;
    firstName: string;
    roleTitle: string;
    startup: {
      id: string;
      name: string;
      slug: string;
      domain: string;
      sector: string;
      hqCity: string;
    };
    primaryContact: {
      email: string | null;
      emailConfidence: ContactConfidence;
    } | null;
  };
  matchSummary: {
    id: string;
    score: number;
    category: MatchCategory;
    reasons: string[];
  } | null;
  activities: EmailActivityDTO[];
}

// ==========================================
// Milestone 5: Outreach Pipeline, Dashboard & Settings Schemas
// ==========================================

export const OutreachQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  stage: OutreachStageSchema.optional(),
  sort: z
    .enum(['lastAction_desc', 'followUp_asc', 'founder_asc'])
    .optional()
    .default('lastAction_desc'),
});
export type OutreachQueryInput = z.infer<typeof OutreachQuerySchema>;

export const CreateOutreachSchema = z.object({
  founderId: z.string().uuid(),
  stage: OutreachStageSchema.optional().default('DRAFTED'),
  notes: z.string().trim().max(2000).nullable().optional(),
  nextFollowUpAt: z.string().datetime().nullable().optional(),
});
export type CreateOutreachInput = z.infer<typeof CreateOutreachSchema>;

export const UpdateOutreachSchema = z.object({
  stage: OutreachStageSchema.optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  nextFollowUpAt: z.string().datetime().nullable().optional(),
});
export type UpdateOutreachInput = z.infer<typeof UpdateOutreachSchema>;

export const UpdateSettingsSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  testEmail: z.string().trim().email('Enter a valid test email address').toLowerCase().optional(),
});
export type UpdateSettingsInput = z.infer<typeof UpdateSettingsSchema>;

export interface OutreachItemDTO {
  id: string;
  founderId: string;
  stage: OutreachStage;
  notes: string | null;
  lastActionAt: string;
  nextFollowUpAt: string | null;
  createdAt: string;
  updatedAt: string;
  latestDraft: {
    id: string;
    subject: string;
    wordCount: number;
    lastTestSentAt: string | null;
    updatedAt: string;
  } | null;
  latestTestTransport: 'BREVO' | 'RESEND' | 'SMTP' | 'LOCAL_PREVIEW' | 'NONE';
  founder: {
    id: string;
    fullName: string;
    roleTitle: string;
    startup: {
      id: string;
      name: string;
      slug: string;
      sector: string;
      hqCity: string;
    };
    primaryContact: {
      email: string | null;
      emailConfidence: ContactConfidence;
    } | null;
  };
  activities: EmailActivityDTO[];
}

export interface OutreachListResponse {
  items: OutreachItemDTO[];
  stageCounts: Array<{ stage: OutreachStage; label: string; count: number }>;
  total: number;
}

export interface DashboardSummaryDTO {
  totals: {
    totalStartups: number;
    totalFounders: number;
    savedMatchesCount: number;
    draftsCount: number;
    selfTestEmailsCount: number;
    smtpDeliveredCount: number;
    brevoAcceptedCount?: number;
    resendAcceptedCount?: number;
    smtpSentCount?: number;
    localPreviewCount: number;
    profileCompleteness: number;
  };
  outreachDistribution: Array<{ stage: OutreachStage; label: string; count: number }>;
  emailConfidenceDistribution: Array<{
    confidence: ContactConfidence;
    label: string;
    count: number;
  }>;
  topMatches: Array<{
    id: string;
    founderId: string;
    score: number;
    category: MatchCategory;
    founderName: string;
    roleTitle: string;
    startupName: string;
    startupSlug: string;
    sector: string;
    emailConfidence: ContactConfidence;
  }>;
  recentDrafts: Array<{
    id: string;
    founderId: string;
    subject: string;
    wordCount: number;
    founderName: string;
    startupName: string;
    lastTestSentAt: string | null;
    updatedAt: string;
  }>;
  recentActivity: Array<{
    id: string;
    type: string;
    founderId: string;
    founderName: string;
    startupName: string;
    recipientEmail: string | null;
    transportMode: string;
    createdAt: string;
  }>;
}

export interface SettingsDTO {
  account: AuthUser;
  profileSummary: {
    completenessScore: number;
    skillsCount: number;
    college: string | null;
    currentRole: string | null;
    currentLocation: string | null;
    onboardingCompleted: boolean;
  };
  safety: {
    safeTestSendOnly: boolean;
    selfOnlyRecipient: string;
  };
  smtp: {
    configured: boolean;
    hostSet: boolean;
    port: number;
    fromName: string;
  };
  emailTransport?: {
    activeProvider: 'BREVO' | 'RESEND' | 'SMTP' | 'LOCAL_PREVIEW';
    brevoConfigured?: boolean;
    resendConfigured: boolean;
    smtpConfigured: boolean;
    fromName: string;
    senderConfigured: boolean;
  };
  ollama: {
    configured: boolean;
    reachable: boolean;
    model: string;
    baseUrl: string;
  };
}




