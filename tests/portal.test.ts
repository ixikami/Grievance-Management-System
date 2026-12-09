import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  claimFirstRunDemoPasscode,
  demoAssignStaff,
  demoEscalateCase,
  demoGetGrievanceDetail,
  demoListGrievances,
  demoPostMessage,
  demoSubmitGrievance,
  getDemoUserProfile,
  isDemoPasscodeConfigured,
  issueDemoSessionToken,
  verifyDemoPasscode,
  verifyDemoSessionToken,
  type DemoSessionClaims,
} from '../src/server/demoStore.ts';
import {
  canTransitionStatus,
  detectMagicByteMime,
  grievanceSubmissionSchema,
  hasSensitiveSafetySignals,
  isGrievanceOverdue,
  isValidUniversityEmail,
  stripExplicitPiiForAi,
  validateAttachmentBytes,
} from '../src/shared/validation.ts';

describe('University Domain & Submission Validation', () => {
  it('enforces @gla.ac.in email domain restriction', () => {
    expect(isValidUniversityEmail('student_cs26@gla.ac.in')).toBe(true);
    expect(isValidUniversityEmail('student_cs26@gla.ac.in', '@gla.ac.in')).toBe(true);
    expect(isValidUniversityEmail('PROF.USER@GLA.AC.IN')).toBe(true);
    expect(isValidUniversityEmail('someone@gmail.com')).toBe(false);
    expect(isValidUniversityEmail('fake-gla.ac.in@evil.com')).toBe(false);
  });

  it('validates grievance submission payload and rejects missing consent or short description', () => {
    const valid = grievanceSubmissionSchema.safeParse({
      category: 'Hostel Issues',
      department: 'Hostel & Residential Life',
      title: 'Water outage in Wing C',
      description: 'Drinking water coolers on the third floor have been dry since yesterday morning.',
      location: 'Wing C, 3rd Floor',
      priority: 'HIGH',
      isConfidential: true,
      consentAccepted: true,
    });
    expect(valid.success).toBe(true);

    const noConsent = grievanceSubmissionSchema.safeParse({
      category: 'Hostel Issues',
      department: 'Hostel & Residential Life',
      title: 'Water outage in Wing C',
      description: 'Drinking water coolers on the third floor have been dry since yesterday morning.',
      priority: 'HIGH',
      isConfidential: false,
      consentAccepted: false,
    });
    expect(noConsent.success).toBe(false);

    const tooShort = grievanceSubmissionSchema.safeParse({
      category: 'Hostel Issues',
      department: 'Hostel & Residential Life',
      title: 'Help',
      description: 'Broken',
      priority: 'LOW',
      isConfidential: false,
      consentAccepted: true,
    });
    expect(tooShort.success).toBe(false);
  });
});

describe('Magic-Byte Attachment Security Validation', () => {
  it('accepts valid PNG and PDF signatures', () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    expect(detectMagicByteMime(pngBytes)).toBe('image/png');
    expect(validateAttachmentBytes(pngBytes, 'image/png').valid).toBe(true);

    const pdfBytes = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0x00, 0x00, 0x00,
    ]);
    expect(detectMagicByteMime(pdfBytes)).toBe('application/pdf');
    expect(validateAttachmentBytes(pdfBytes, 'application/pdf').valid).toBe(true);
  });

  it('rejects executable or mismatched MIME spoofing', () => {
    // MZ header disguised as image/png
    const exeBytes = new Uint8Array([
      0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00,
    ]);
    const res = validateAttachmentBytes(exeBytes, 'image/png');
    expect(res.valid).toBe(false);

    const pdfBytes = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x00, 0x00, 0x00,
    ]);
    const mismatch = validateAttachmentBytes(pdfBytes, 'image/jpeg');
    expect(mismatch.valid).toBe(false);
  });
});

describe('Status Transitions, Reopen Window, and Overdue Logic', () => {
  it('enforces controlled transitions and 7-day reopen policy', () => {
    // Student cannot jump SUBMITTED -> RESOLVED
    expect(canTransitionStatus('SUBMITTED', 'RESOLVED', 'STUDENT').allowed).toBe(false);

    // Student can reopen RESOLVED within deadline
    const future = new Date(Date.now() + 86400_000);
    expect(canTransitionStatus('RESOLVED', 'REOPENED', 'STUDENT', future).allowed).toBe(true);

    // Student cannot reopen RESOLVED after deadline expires
    const past = new Date(Date.now() - 86400_000);
    expect(canTransitionStatus('RESOLVED', 'REOPENED', 'STUDENT', past).allowed).toBe(false);

    // Staff can transition IN_PROGRESS -> RESOLVED
    expect(canTransitionStatus('IN_PROGRESS', 'RESOLVED', 'STAFF').allowed).toBe(true);
    // Staff cannot modify CLOSED case
    expect(canTransitionStatus('CLOSED', 'IN_PROGRESS', 'STAFF').allowed).toBe(false);
  });

  it('computes overdue status dynamically from dueAt', () => {
    const pastDue = new Date(Date.now() - 3600_000);
    const futureDue = new Date(Date.now() + 3600_000);

    expect(isGrievanceOverdue({ status: 'IN_PROGRESS', dueAt: pastDue })).toBe(true);
    expect(isGrievanceOverdue({ status: 'RESOLVED', dueAt: pastDue })).toBe(false);
    expect(isGrievanceOverdue({ status: 'IN_PROGRESS', dueAt: futureDue })).toBe(false);
  });
});

describe('Privacy Scrubbing & Safety Escalation Banner Signals', () => {
  it('scrubs explicit emails, phones, and university IDs before AI prompts', () => {
    const scrubbed = stripExplicitPiiForAi(
      'Contact aarav_cs26@gla.ac.in or 9876543210, roll 2615000421.'
    );
    expect(scrubbed).not.toContain('aarav_cs26@gla.ac.in');
    expect(scrubbed).not.toContain('9876543210');
    expect(scrubbed).not.toContain('2615000421');
  });

  it('triggers deterministic safety banner on harassment or threat keywords', () => {
    expect(hasSensitiveSafetySignals('Harassment and Misconduct', 'General report')).toBe(true);
    expect(hasSensitiveSafetySignals('Hostel Issues', 'Senior students are ragging first years')).toBe(true);
    expect(hasSensitiveSafetySignals('Library and Laboratory', 'Printer out of toner')).toBe(false);
  });
});

describe('Firestore Security Rules Invariants Verification', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('enforces student A / student B isolation and unassigned staff isolation', () => {
    expect(rulesText).toContain('resource.data.studentId == request.auth.uid');
    expect(rulesText).toContain('resource.data.assignedStaffId == request.auth.uid');
    expect(rulesText).toContain('allow read, write: if false;');
  });

  it('isolates internal_note messages from students and private_identity from staff', () => {
    expect(rulesText).toContain("existing().messageType != 'internal_note'");
    expect(rulesText).toContain("resource.data.messageType != 'internal_note'");
    expect(rulesText).toContain('existing().studentId == request.auth.uid || isAdmin()');
  });

  it('enforces unique feedback per grievance and blocks self-role escalation', () => {
    expect(rulesText).toContain("feedbackId == 'rating'");
    expect(rulesText).toContain('!exists(/databases/$(database)/documents/grievances/$(grievanceId)/feedback/rating)');
    expect(rulesText).toContain("incoming().role == 'STUDENT'");
    expect(rulesText).toContain('incoming().role == existing().role');
  });
});

describe('Academic Demo ID/Password Auth & Server RBAC Isolation', () => {
  it('claims first-run passcode securely with scrypt and signs/verifies HMAC demo tokens', () => {
    if (!isDemoPasscodeConfigured()) {
      expect(claimFirstRunDemoPasscode('123').ok).toBe(false);
      expect(claimFirstRunDemoPasscode('proctor-demo-2026').ok).toBe(true);
      expect(claimFirstRunDemoPasscode('overwrite-attempt').ok).toBe(false);
      expect(verifyDemoPasscode('proctor-demo-2026')).toBe(true);
      expect(verifyDemoPasscode('wrong-passcode')).toBe(false);
    }

    const studentProfile = getDemoUserProfile('demo-student-aarav')!;
    const token = issueDemoSessionToken(studentProfile, 'GLA-STU-2026');
    const verified = verifyDemoSessionToken(token);
    expect(verified?.uid).toBe('demo-student-aarav');
    expect(verified?.role).toBe('STUDENT');
    expect(verifyDemoSessionToken(`${token}tamper`)).toBeNull();
  });

  it('enforces student isolation, staff confidentiality masking, internal note secrecy, and admin-only actions', () => {
    const studentA: DemoSessionClaims = verifyDemoSessionToken(
      issueDemoSessionToken(getDemoUserProfile('demo-student-aarav')!, 'GLA-STU-2026')
    )!;
    const studentB: DemoSessionClaims = verifyDemoSessionToken(
      issueDemoSessionToken(getDemoUserProfile('demo-student-ananya')!, 'GLA-STU-2027')
    )!;
    const staffPriya: DemoSessionClaims = verifyDemoSessionToken(
      issueDemoSessionToken(getDemoUserProfile('demo-staff-priya')!, 'GLA-STF-108')
    )!;
    const adminUser: DemoSessionClaims = verifyDemoSessionToken(
      issueDemoSessionToken(getDemoUserProfile('demo-admin-dean')!, 'GLA-ADM-001')
    )!;

    // Account starts cleanly without auto-generated past grievances
    expect(demoListGrievances(studentA)).toHaveLength(0);

    // Student A submits a confidential grievance
    const created = demoSubmitGrievance(studentA, {
      category: 'Academic Concerns',
      department: 'Computer Engineering & Applications',
      title: 'Confidential grading concern in CS301',
      description: 'Marks for practical viva were omitted from the departmental sheet despite attendance.',
      priority: 'HIGH',
      isConfidential: true,
      consentAccepted: true,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const grievanceId = created.grievance.id;
    expect(created.grievance.reporterLabel).toBe('Confidential Reporter');

    // Fresh login session for Student A sees only the submitted grievance
    const studentAReLogin = verifyDemoSessionToken(
      issueDemoSessionToken(getDemoUserProfile('demo-student-aarav')!, 'GLA-STU-2026')
    )!;
    const listedAfterRelogin = demoListGrievances(studentAReLogin);
    expect(listedAfterRelogin).toHaveLength(1);
    expect(listedAfterRelogin[0].id).toBe(grievanceId);

    // Student B cannot open Student A's grievance
    expect(demoGetGrievanceDetail(grievanceId, studentB)).toBeNull();

    // Unassigned Staff cannot open the grievance
    expect(demoGetGrievanceDetail(grievanceId, staffPriya)).toBeNull();

    // Student or Staff cannot assign or escalate (Admin-only)
    expect(demoAssignStaff(grievanceId, studentA, 'demo-staff-priya').ok).toBe(false);
    expect(demoEscalateCase(grievanceId, staffPriya, 'Trying to escalate').ok).toBe(false);

    // Admin assigns Staff Priya
    expect(demoAssignStaff(grievanceId, adminUser, 'demo-staff-priya').ok).toBe(true);

    // Staff Priya posts an internal note
    const noteRes = demoPostMessage(grievanceId, staffPriya, {
      body: 'Internal verification scheduled with lab instructor.',
      messageType: 'internal_note',
    });
    expect(noteRes.ok).toBe(true);

    // Staff Priya can read the case and internal note, but NOT privateIdentity
    const staffView = demoGetGrievanceDetail(grievanceId, staffPriya)!;
    expect(staffView.privateIdentity).toBeNull();
    expect(staffView.messages.some((m) => m.messageType === 'internal_note')).toBe(true);

    // Student A can read own privateIdentity, but NEVER staff internal notes
    const studentView = demoGetGrievanceDetail(grievanceId, studentA)!;
    expect(studentView.privateIdentity?.email).toBe('aarav.sharma_cs26@gla.ac.in');
    expect(studentView.messages.some((m) => m.messageType === 'internal_note')).toBe(false);
  });
});
