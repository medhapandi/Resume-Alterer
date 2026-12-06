import { z } from 'zod';

export const DocNodeSchema = z.object({
  docNodeId: z.string(),
  text: z.string(),
  styleId: z.string().nullable(),
  isListItem: z.boolean(),
  inTable: z.boolean(),
  hasHyperlink: z.boolean(),
  charLength: z.number().int().nonnegative(),
});
export type DocNode = z.infer<typeof DocNodeSchema>;

export const ResumeProfileSchema = z.object({
  summary: z
    .object({
      docNodeId: z.string(),
      text: z.string(),
    })
    .optional(),
  skills: z.array(
    z.object({
      name: z.string(),
      docNodeIds: z.array(z.string()),
    })
  ),
  experience: z.array(
    z.object({
      employer: z.string(),
      title: z.string(),
      dateRange: z.string(),
      bullets: z.array(
        z.object({
          docNodeId: z.string(),
          text: z.string(),
        })
      ),
    })
  ),
  projects: z.array(
    z.object({
      name: z.string(),
      bullets: z.array(
        z.object({
          docNodeId: z.string(),
          text: z.string(),
        })
      ),
    })
  ),
  education: z.array(
    z.object({
      institution: z.string(),
      degree: z.string(),
      docNodeId: z.string().optional(),
    })
  ),
  certifications: z.array(z.string()),
  sections: z.array(z.string()),
});
export type ResumeProfile = z.infer<typeof ResumeProfileSchema>;

export const JobRequirementsSchema = z.object({
  roleTitle: z.string(),
  requiredSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  experienceYears: z.string().nullable(),
  responsibilities: z.array(z.string()),
  tools: z.array(z.string()),
  keywords: z.array(z.string()),
});
export type JobRequirements = z.infer<typeof JobRequirementsSchema>;

export const MatchStatusSchema = z.enum([
  'supported',
  'partially_supported',
  'not_found',
  'not_applicable',
]);
export type MatchStatus = z.infer<typeof MatchStatusSchema>;

export const MatchItemSchema = z.object({
  requirement: z.string(),
  category: z.enum(['required_skill', 'preferred_skill', 'tool', 'responsibility', 'keyword']),
  status: MatchStatusSchema,
  evidenceNodeIds: z.array(z.string()),
  notes: z.string(),
});
export type MatchItem = z.infer<typeof MatchItemSchema>;

export const MatchMatrixSchema = z.object({
  roleTitle: z.string(),
  items: z.array(MatchItemSchema),
});
export type MatchMatrix = z.infer<typeof MatchMatrixSchema>;

export const ATSPillarSchema = z.object({
  id: z.string(),
  label: z.string(),
  score: z.number().min(0).max(100),
  weightPct: z.number().min(0).max(100),
  summary: z.string(),
});
export type ATSPillar = z.infer<typeof ATSPillarSchema>;

export const JDRefinedSchema = z.object({
  roleTitle: z.string(),
  seniority: z.string(),
  mustHaveSkills: z.array(z.string()),
  niceToHaveSkills: z.array(z.string()),
  knockoutCriteria: z.array(z.string()),
  coreFocus: z.string(),
});
export type JDRefined = z.infer<typeof JDRefinedSchema>;

export const ATSAuditSchema = z.object({
  overallScore: z.number().min(0).max(100),
  projectedScore: z.number().min(0).max(100),
  keywordCoveragePct: z.number().min(0).max(100),
  actionVerbPct: z.number().min(0).max(100),
  quantifiedBulletPct: z.number().min(0).max(100),
  structureScorePct: z.number().min(0).max(100),
  matchedKeywords: z.array(z.string()),
  missingKeywords: z.array(z.string()),
  weakBulletsCount: z.number().int().nonnegative(),
  pillars: z.array(ATSPillarSchema).default([]),
  jdRefined: JDRefinedSchema.optional(),
  topWins: z.array(z.string()).default([]),
  repeatedVerbs: z.array(z.string()).default([]),
  disclaimer: z.string(),
});
export type ATSAudit = z.infer<typeof ATSAuditSchema>;

export const FactFlagCodeSchema = z.enum([
  'FABRICATED_METRIC',
  'UNSUPPORTED_TECH',
  'IMMUTABLE_FACT_VIOLATION',
  'LAYOUT_OVERFLOW_RISK',
]);
export type FactFlagCode = z.infer<typeof FactFlagCodeSchema>;

export const FactFlagSchema = z.object({
  code: FactFlagCodeSchema,
  severity: z.enum(['error', 'warning']),
  message: z.string(),
  token: z.string().optional(),
});
export type FactFlag = z.infer<typeof FactFlagSchema>;

export const ProposedChangeSchema = z.object({
  changeId: z.string(),
  docNodeId: z.string(),
  sectionLabel: z.string(),
  originalText: z.string(),
  proposedText: z.string(),
  conciseText: z.string(),
  reason: z.string(),
  sourceNodeIds: z.array(z.string()).min(1),
  status: z.enum(['pending', 'approved', 'rejected', 'edited']).default('pending'),
  useConcise: z.boolean().default(false),
  flags: z.array(FactFlagSchema).default([]),
});
export type ProposedChange = z.infer<typeof ProposedChangeSchema>;

export const BYOKProviderSchema = z.enum([
  'gemini',
  'openai',
  'anthropic',
  'custom',
]);
export type BYOKProvider = z.infer<typeof BYOKProviderSchema>;

export const RuntimeModeSchema = z.enum([
  'deterministic-local',
  'byok-llm',
]);
export type RuntimeMode = z.infer<typeof RuntimeModeSchema>;
