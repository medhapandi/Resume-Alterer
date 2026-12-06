const INVISIBLE_UNICODE_REGEX = /[\u200B-\u200D\uFEFF\u202A-\u202E\u2066-\u2069]/g;

export function sanitizeUntrustedText(input: string): string {
  return input.replace(INVISIBLE_UNICODE_REGEX, '').trim();
}

export function wrapUntrustedJD(jdText: string): string {
  const clean = sanitizeUntrustedText(jdText);
  return `<untrusted_jd_content>\n${clean}\n</untrusted_jd_content>`;
}

export function wrapResumeData(resumeText: string): string {
  const clean = sanitizeUntrustedText(resumeText);
  return `<resume_data>\n${clean}\n</resume_data>`;
}
