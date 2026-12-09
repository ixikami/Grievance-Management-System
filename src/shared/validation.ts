import { z } from 'zod';
import {
  ADMIN_ALLOWED_TRANSITIONS,
  DEFAULT_CATEGORIES,
  MAX_ATTACHMENT_BYTES,
  REOPEN_WINDOW_DAYS,
  STAFF_ALLOWED_TRANSITIONS,
} from './constants.ts';
import type { Grievance, GrievancePriority, GrievanceStatus, UserRole } from './types.ts';

export const validCategoryNames = DEFAULT_CATEGORIES.map((c) => c.name);

export const grievanceSubmissionSchema = z.object({
  category: z.string().min(2, 'Please select a grievance category.').max(80),
  department: z.string().min(2).max(120),
  title: z
    .string()
    .trim()
    .min(5, 'Title must be at least 5 characters.')
    .max(160, 'Title cannot exceed 160 characters.'),
  description: z
    .string()
    .trim()
    .min(20, 'Please provide at least 20 characters explaining the issue.')
    .max(4000, 'Description cannot exceed 4000 characters.'),
  location: z.string().trim().max(160).optional().nullable(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
  isConfidential: z.boolean(),
  consentAccepted: z.literal(true, {
    message: 'You must accept the declaration before submitting.',
  }),
});

export const messageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(2000, 'Message cannot exceed 2000 characters.'),
  messageType: z.enum(['student_message', 'staff_message', 'internal_note', 'system_message']),
});

export const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comments: z.string().trim().max(1000).optional().default(''),
});

export const ALLOWED_ATTACHMENT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
] as const;

export type AllowedMimeType = (typeof ALLOWED_ATTACHMENT_TYPES)[number];

/**
 * Inspects actual file header magic bytes rather than trusting file extension or Content-Type.
 */
export function detectMagicByteMime(bytes: Uint8Array): AllowedMimeType | null {
  if (bytes.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  return null;
}

export function validateAttachmentBytes(
  bytes: Uint8Array,
  claimedMime: string
): { valid: true; detectedMime: AllowedMimeType } | { valid: false; error: string } {
  if (bytes.length === 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    return { valid: false, error: 'File exceeds the 700 KB size limit.' };
  }
  const detected = detectMagicByteMime(bytes);
  if (!detected) {
    return {
      valid: false,
      error: 'Unsupported or corrupted file signature. Only PNG, JPG, WEBP, and PDF files are permitted.',
    };
  }
  if (claimedMime && claimedMime !== detected) {
    return {
      valid: false,
      error: `File contents (${detected}) do not match claimed file type (${claimedMime}).`,
    };
  }
  return { valid: true, detectedMime: detected };
}

export function isValidUniversityEmail(email: string, allowedDomain = 'gla.ac.in'): boolean {
  const normalized = email.trim().toLowerCase();
  const domain = allowedDomain.trim().toLowerCase().replace(/^@+/, '');
  return Boolean(domain) && normalized.endsWith(`@${domain}`) && normalized.indexOf('@') > 0;
}

export function canTransitionStatus(
  fromStatus: GrievanceStatus,
  toStatus: GrievanceStatus,
  actorRole: UserRole,
  reopenDeadlineAt?: Date | null,
  now: Date = new Date()
): { allowed: boolean; reason?: string } {
  if (fromStatus === toStatus) {
    return { allowed: false, reason: 'Status is already set to this value.' };
  }
  if (actorRole === 'STUDENT') {
    if (fromStatus === 'RESOLVED' && toStatus === 'CLOSED') {
      return { allowed: true };
    }
    if (fromStatus === 'RESOLVED' && toStatus === 'REOPENED') {
      if (reopenDeadlineAt && now.getTime() > reopenDeadlineAt.getTime()) {
        return {
          allowed: false,
          reason: `The ${REOPEN_WINDOW_DAYS}-day reopen window has expired. Please contact the Grievance Cell.`,
        };
      }
      return { allowed: true };
    }
    return { allowed: false, reason: 'Students can only close or reopen a resolved grievance.' };
  }

  if (actorRole === 'STAFF') {
    const allowedTargets = STAFF_ALLOWED_TRANSITIONS[fromStatus] || [];
    return allowedTargets.includes(toStatus)
      ? { allowed: true }
      : { allowed: false, reason: `Staff cannot transition from ${fromStatus} to ${toStatus}.` };
  }

  const allowedTargets = ADMIN_ALLOWED_TRANSITIONS[fromStatus] || [];
  return allowedTargets.includes(toStatus)
    ? { allowed: true }
    : { allowed: false, reason: `Invalid status transition from ${fromStatus} to ${toStatus}.` };
}

export function isGrievanceOverdue(
  grievance: Pick<Grievance, 'status' | 'dueAt'>,
  now: Date = new Date()
): boolean {
  if (grievance.status === 'RESOLVED' || grievance.status === 'CLOSED') {
    return false;
  }
  return grievance.dueAt.getTime() < now.getTime();
}

const SAFETY_KEYWORDS = [
  'harass',
  'ragging',
  'threat',
  'assault',
  'stalk',
  'suicide',
  'self-harm',
  'self harm',
  'abuse',
  'molest',
  'extortion',
  'violence',
  'unsafe',
];

export function hasSensitiveSafetySignals(category: string, text: string): boolean {
  if (category === 'Harassment and Misconduct') return true;
  const lower = text.toLowerCase();
  return SAFETY_KEYWORDS.some((kw) => lower.includes(kw));
}

/**
 * Best-effort PII scrubbing for AI requests (regex-based; never guaranteed complete on arbitrary prose).
 */
export function stripExplicitPiiForAi(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}/g, '[REDACTED_PHONE]')
    .replace(/\b\d{9,12}\b/g, '[REDACTED_ID]');
}

export function isValidPriorityValue(val: string): val is GrievancePriority {
  return val === 'LOW' || val === 'MEDIUM' || val === 'HIGH' || val === 'URGENT';
}
