import type {
  FactFlag,
  JobRequirements,
  ProposedChange,
  ResumeProfile,
} from '@resume-alterer/shared-schemas';

const NUMBER_TOKEN_REGEX = /\b\d+(?:\.\d+)?%?\b/g;

// Curated common tech/skill tokens for deterministic unsupported-tech detection
const KNOWN_TECH_TOKENS = [
  'Kubernetes', 'Docker', 'Terraform', 'AWS', 'GCP', 'Azure', 'React', 'TypeScript',
  'JavaScript', 'Python', 'FastAPI', 'Django', 'Flask', 'PostgreSQL', 'MySQL', 'MongoDB',
  'Redis', 'GraphQL', 'Next.js', 'Node.js', 'Rust', 'Go', 'Java', 'Spring', 'C++',
  'PyTorch', 'TensorFlow', 'Kafka', 'Spark', 'Snowflake', 'Airflow', 'Linux', 'Git',
  'CI/CD', 'WebGPU', 'ONNX', 'Tailwind', 'Vite', 'Playwright', 'Selenium',
];

const DEGREE_TOKENS = [
  'B.Tech', 'BTech', 'B.E.', 'B.Sc', 'BSc', 'BCA', 'BBA', 'B.Com',
  'M.Tech', 'MTech', 'M.Sc', 'MSc', 'MCA', 'MBA', 'PhD', 'Diploma',
  'Bachelor', 'Master', 'Associate',
];

function extractNumbers(text: string): Set<string> {
  const matches = text.match(NUMBER_TOKEN_REGEX) ?? [];
  return new Set(matches);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsToken(haystack: string, token: string): boolean {
  const re = new RegExp(`(^|[^a-zA-Z0-9])${escapeRegex(token)}([^a-zA-Z0-9]|$)`, 'i');
  return re.test(haystack);
}

export function validateProposedChange(
  proposal: ProposedChange,
  profile: ResumeProfile,
  jd: JobRequirements,
  allResumeText: string
): FactFlag[] {
  const flags: FactFlag[] = [];
  const candidateText = proposal.useConcise ? proposal.conciseText : proposal.proposedText;

  // 1. Numeric / Metric Diff Check (warning only, never blocks layout/approve)
  const origNumbers = extractNumbers(proposal.originalText);
  const propNumbers = extractNumbers(candidateText);
  for (const num of propNumbers) {
    if (!origNumbers.has(num) && !containsToken(allResumeText, num)) {
      flags.push({
        code: 'FABRICATED_METRIC',
        severity: 'warning',
        message: `New numeric value "${num}" added (verify accuracy before export).`,
        token: num,
      });
    }
  }

  // 2. Immutable Employer / Title / Certification Check (hard error) & Summary Degree Check (warning)
  const immutableValues = [
    ...profile.experience.map((e) => e.employer),
    ...profile.experience.map((e) => e.title),
    ...profile.certifications,
  ].filter((v) => v.trim().length > 2);

  for (const fact of immutableValues) {
    if (containsToken(proposal.originalText, fact) && !containsToken(candidateText, fact)) {
      flags.push({
        code: 'IMMUTABLE_FACT_VIOLATION',
        severity: 'error',
        message: `Immutable fact "${fact}" was altered or removed.`,
        token: fact,
      });
    }
  }

  for (const deg of DEGREE_TOKENS) {
    if (containsToken(proposal.originalText, deg) && !containsToken(candidateText, deg)) {
      flags.push({
        code: 'IMMUTABLE_FACT_VIOLATION',
        severity: proposal.sectionLabel === 'Professional Summary' ? 'warning' : 'error',
        message: `Degree "${deg}" was omitted from this rewrite (verify if you want it kept).`,
        token: deg,
      });
    }
  }

  // Reject any newly introduced degree/credential not in original resume
  for (const deg of DEGREE_TOKENS) {
    if (containsToken(candidateText, deg) && !containsToken(allResumeText, deg)) {
      flags.push({
        code: 'IMMUTABLE_FACT_VIOLATION',
        severity: 'error',
        message: `Degree/credential "${deg}" is not present in the original resume.`,
        token: deg,
      });
    }
  }

  // 3. Layout Overflow Risk (>45% longer than original)
  if (
    proposal.originalText.length > 0 &&
    candidateText.length > Math.ceil(proposal.originalText.length * 1.45)
  ) {
    flags.push({
      code: 'LAYOUT_OVERFLOW_RISK',
      severity: 'warning',
      message: `Proposed text (${candidateText.length} chars) exceeds original (${proposal.originalText.length} chars) by >45%.`,
    });
  }

  return flags;
}
