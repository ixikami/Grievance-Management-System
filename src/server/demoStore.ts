import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_CATEGORIES,
  REOPEN_WINDOW_DAYS,
  SEEDED_STAFF_DIRECTORY,
} from '../shared/constants.ts';
import type {
  AppNotification,
  AuditLog,
  Grievance,
  GrievanceAttachment,
  GrievanceCategory,
  GrievanceFeedback,
  GrievanceMessage,
  GrievancePriority,
  GrievanceStatus,
  MessageType,
  PrivateReporterIdentity,
  StaffDirectoryEntry,
  StatusHistoryEntry,
  SupportedLanguage,
  UserProfile,
  UserRole,
} from '../shared/types.ts';
import {
  canTransitionStatus,
  feedbackSchema,
  grievanceSubmissionSchema,
  messageSchema,
} from '../shared/validation.ts';

export interface DemoLoginAccount {
  loginId: string;
  uid: string;
  fullName: string;
  email: string;
  universityId: string;
  role: UserRole;
  department: string;
  label: string;
}

export const DEMO_LOGIN_ACCOUNTS: DemoLoginAccount[] = [
  {
    loginId: 'GLA-STU-2026',
    uid: 'demo-student-aarav',
    fullName: 'Aarav Sharma',
    email: 'aarav.sharma_cs26@gla.ac.in',
    universityId: '2615000421',
    role: 'STUDENT',
    department: 'Computer Engineering & Applications',
    label: 'Aarav Sharma (B.Tech CS)',
  },
  {
    loginId: 'GLA-STU-2027',
    uid: 'demo-student-ananya',
    fullName: 'Ananya Singh',
    email: 'ananya.singh_ec26@gla.ac.in',
    universityId: '2615000814',
    role: 'STUDENT',
    department: 'Electronics & Communication Engineering',
    label: 'Ananya Singh (B.Tech EC)',
  },
  {
    loginId: 'GLA-STF-108',
    uid: 'demo-staff-priya',
    fullName: 'Dr. Priya Verma',
    email: 'priya.verma@gla.ac.in',
    universityId: 'FAC-CEA-108',
    role: 'STAFF',
    department: 'Computer Engineering & Applications',
    label: 'Dr. Priya Verma (Faculty Coordinator)',
  },
  {
    loginId: 'GLA-STF-204',
    uid: 'demo-staff-raghav',
    fullName: 'Mr. Raghavendra Singh',
    email: 'raghavendra.singh@gla.ac.in',
    universityId: 'STF-HST-204',
    role: 'STAFF',
    department: 'Hostel & Residential Life',
    label: 'Mr. Raghavendra Singh (Chief Hostel Warden)',
  },
  {
    loginId: 'GLA-ADM-001',
    uid: 'demo-admin-dean',
    fullName: 'Prof. S. K. Dubey (Dean Grievance Cell)',
    email: BOOTSTRAPPED_ADMIN_EMAIL,
    universityId: 'ADM-GLA-001',
    role: 'ADMIN',
    department: 'Proctor & Internal Complaints Committee',
    label: 'Prof. S. K. Dubey (Dean Grievance Cell)',
  },
];

export interface DemoSessionClaims {
  uid: string;
  loginId: string;
  role: UserRole;
  email: string;
  fullName: string;
  universityId: string;
  department: string;
  exp: number;
}

const SESSION_SIGNING_SECRET =
  process.env.SESSION_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface PasscodeRecord {
  saltHex: string;
  hashHex: string;
}

let claimedDemoPasscode: PasscodeRecord | null = null;

function hashPasscodeWithSalt(passcode: string, saltHex: string): string {
  return crypto.scryptSync(passcode, saltHex, 64).toString('hex');
}

function getEnvPasscode(): string | null {
  const raw = process.env.DEMO_LOGIN_PASSCODE?.trim();
  return raw && raw.length >= 4 ? raw : null;
}

export function isDemoPasscodeConfigured(): boolean {
  return getEnvPasscode() !== null || claimedDemoPasscode !== null;
}

export function getDemoPasscodeSource(): 'env' | 'session' | 'none' {
  if (getEnvPasscode() !== null) return 'env';
  if (claimedDemoPasscode !== null) return 'session';
  return 'none';
}

export function claimFirstRunDemoPasscode(passcode: string): { ok: true } | { ok: false; error: string } {
  if (getEnvPasscode() !== null) {
    return { ok: false, error: 'Demo passcode is already configured by the server environment.' };
  }
  if (claimedDemoPasscode !== null) {
    return { ok: false, error: 'Demo passcode has already been initialized. Please sign in with it.' };
  }
  const trimmed = passcode.trim();
  if (trimmed.length < 6 || trimmed.length > 64) {
    return { ok: false, error: 'Demo passcode must be between 6 and 64 characters.' };
  }
  const saltHex = crypto.randomBytes(16).toString('hex');
  claimedDemoPasscode = {
    saltHex,
    hashHex: hashPasscodeWithSalt(trimmed, saltHex),
  };
  saveStoreToDisk();
  return { ok: true };
}

export function verifyDemoPasscode(candidate: string): boolean {
  const envCode = getEnvPasscode();
  const trimmed = candidate.trim();
  if (!trimmed) return false;

  if (envCode !== null) {
    const a = Buffer.from(trimmed, 'utf8');
    const b = Buffer.from(envCode, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  if (!claimedDemoPasscode) return false;
  const candidateHash = Buffer.from(
    hashPasscodeWithSalt(trimmed, claimedDemoPasscode.saltHex),
    'hex'
  );
  const storedHash = Buffer.from(claimedDemoPasscode.hashHex, 'hex');
  return candidateHash.length === storedHash.length && crypto.timingSafeEqual(candidateHash, storedHash);
}

export function issueDemoSessionToken(user: UserProfile, loginId: string): string {
  const claims: DemoSessionClaims = {
    uid: user.uid,
    loginId,
    role: user.role,
    email: user.email,
    fullName: user.fullName,
    universityId: user.universityId,
    department: user.department,
    exp: Date.now() + 12 * 3600 * 1000,
  };
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `demo.${payload}.${sig}`;
}

export function verifyDemoSessionToken(token: string): DemoSessionClaims | null {
  if (!token.startsWith('demo.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as DemoSessionClaims;
    if (!decoded.uid || !decoded.role || !decoded.exp || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// In-Memory Academic Demo Store (mirrored structure to Firestore collections)
// ---------------------------------------------------------------------------

interface DemoStoreState {
  sequenceNumber: number;
  users: Map<string, UserProfile>;
  staffDirectory: Map<string, StaffDirectoryEntry>;
  categories: Map<string, GrievanceCategory>;
  grievances: Map<string, Grievance>;
  privateIdentities: Map<string, PrivateReporterIdentity>;
  messages: Map<string, GrievanceMessage[]>;
  history: Map<string, StatusHistoryEntry[]>;
  attachments: Map<string, GrievanceAttachment[]>;
  feedback: Map<string, GrievanceFeedback>;
  notifications: AppNotification[];
  auditLogs: AuditLog[];
}

function createInitialStore(): DemoStoreState {
  const now = Date.now();
  const users = new Map<string, UserProfile>();
  for (const acc of DEMO_LOGIN_ACCOUNTS) {
    users.set(acc.uid, {
      uid: acc.uid,
      universityId: acc.universityId,
      fullName: acc.fullName,
      email: acc.email,
      role: acc.role,
      department: acc.department,
      preferredLanguage: 'en',
      createdAt: new Date(now - 7 * 86400_000),
      updatedAt: new Date(now - 86400_000),
    });
  }

  const staffDirectory = new Map<string, StaffDirectoryEntry>();
  for (const s of SEEDED_STAFF_DIRECTORY) {
    staffDirectory.set(s.uid, { ...s });
  }

  const categories = new Map<string, GrievanceCategory>();
  for (const c of DEFAULT_CATEGORIES) {
    categories.set(c.id, { ...c });
  }

  return {
    sequenceNumber: 0,
    users,
    staffDirectory,
    categories,
    grievances: new Map(),
    privateIdentities: new Map(),
    messages: new Map(),
    history: new Map(),
    attachments: new Map(),
    feedback: new Map(),
    notifications: [],
    auditLogs: [],
  };
}

const IS_TEST_ENV = process.env.VITEST === 'true' || process.env.NODE_ENV === 'test';
const DEMO_STORE_PATH = path.resolve(process.cwd(), '.data', 'demo-store.json');

function reviveDate(val: unknown): Date {
  if (val instanceof Date) return val;
  if (typeof val === 'string' || typeof val === 'number') return new Date(val);
  return new Date();
}

function reviveNullableDate(val: unknown): Date | null {
  if (!val) return null;
  return reviveDate(val);
}

interface PersistedDemoStorePayload {
  version: number;
  claimedDemoPasscode: PasscodeRecord | null;
  sequenceNumber: number;
  users: [string, UserProfile][];
  staffDirectory: [string, StaffDirectoryEntry][];
  categories: [string, GrievanceCategory][];
  grievances: [string, Grievance][];
  privateIdentities: [string, PrivateReporterIdentity][];
  messages: [string, GrievanceMessage[]][];
  history: [string, StatusHistoryEntry[]][];
  attachments: [string, GrievanceAttachment[]][];
  feedback: [string, GrievanceFeedback][];
  notifications: AppNotification[];
  auditLogs: AuditLog[];
}

function saveStoreToDisk(): void {
  if (IS_TEST_ENV) return;
  try {
    fs.mkdirSync(path.dirname(DEMO_STORE_PATH), { recursive: true });
    const payload: PersistedDemoStorePayload = {
      version: 1,
      claimedDemoPasscode,
      sequenceNumber: store.sequenceNumber,
      users: Array.from(store.users.entries()),
      staffDirectory: Array.from(store.staffDirectory.entries()),
      categories: Array.from(store.categories.entries()),
      grievances: Array.from(store.grievances.entries()),
      privateIdentities: Array.from(store.privateIdentities.entries()),
      messages: Array.from(store.messages.entries()),
      history: Array.from(store.history.entries()),
      attachments: Array.from(store.attachments.entries()),
      feedback: Array.from(store.feedback.entries()),
      notifications: store.notifications,
      auditLogs: store.auditLogs,
    };
    const tmpPath = `${DEMO_STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpPath, DEMO_STORE_PATH);
  } catch (err) {
    console.warn('Unable to persist demo store to disk:', err);
  }
}

function loadStoreFromDisk(): DemoStoreState {
  const initial = createInitialStore();
  if (IS_TEST_ENV || !fs.existsSync(DEMO_STORE_PATH)) {
    return initial;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(DEMO_STORE_PATH, 'utf8')) as Partial<PersistedDemoStorePayload>;
    if (raw.claimedDemoPasscode) {
      claimedDemoPasscode = raw.claimedDemoPasscode;
    }

    const users = new Map(initial.users);
    for (const [k, v] of raw.users || []) {
      users.set(k, {
        ...v,
        createdAt: reviveDate(v.createdAt),
        updatedAt: reviveDate(v.updatedAt),
      });
    }

    const staffDirectory = new Map(initial.staffDirectory);
    for (const [k, v] of raw.staffDirectory || []) {
      staffDirectory.set(k, v);
    }

    const categories = new Map(initial.categories);
    for (const [k, v] of raw.categories || []) {
      categories.set(k, v);
    }

    const grievances = new Map<string, Grievance>();
    for (const [k, g] of raw.grievances || []) {
      grievances.set(k, {
        ...g,
        escalatedAt: reviveNullableDate(g.escalatedAt),
        dueAt: reviveDate(g.dueAt),
        resolvedAt: reviveNullableDate(g.resolvedAt),
        reopenDeadlineAt: reviveNullableDate(g.reopenDeadlineAt),
        createdAt: reviveDate(g.createdAt),
        updatedAt: reviveDate(g.updatedAt),
      });
    }

    const messages = new Map<string, GrievanceMessage[]>();
    for (const [k, list] of raw.messages || []) {
      messages.set(
        k,
        (list || []).map((m) => ({ ...m, createdAt: reviveDate(m.createdAt) }))
      );
    }

    const history = new Map<string, StatusHistoryEntry[]>();
    for (const [k, list] of raw.history || []) {
      history.set(
        k,
        (list || []).map((h) => ({ ...h, createdAt: reviveDate(h.createdAt) }))
      );
    }

    const attachments = new Map<string, GrievanceAttachment[]>();
    for (const [k, list] of raw.attachments || []) {
      attachments.set(
        k,
        (list || []).map((a) => ({ ...a, createdAt: reviveDate(a.createdAt) }))
      );
    }

    const feedback = new Map<string, GrievanceFeedback>();
    for (const [k, fb] of raw.feedback || []) {
      feedback.set(k, { ...fb, createdAt: reviveDate(fb.createdAt) });
    }

    return {
      sequenceNumber: Number(raw.sequenceNumber || 0),
      users,
      staffDirectory,
      categories,
      grievances,
      privateIdentities: new Map(raw.privateIdentities || []),
      messages,
      history,
      attachments,
      feedback,
      notifications: (raw.notifications || []).map((n) => ({
        ...n,
        createdAt: reviveDate(n.createdAt),
      })),
      auditLogs: (raw.auditLogs || []).map((l) => ({
        ...l,
        createdAt: reviveDate(l.createdAt),
      })),
    };
  } catch (err) {
    console.warn('Could not load persisted demo store, starting clean:', err);
    return initial;
  }
}

const store: DemoStoreState = loadStoreFromDisk();

export function getDemoUserProfile(uid: string): UserProfile | null {
  return store.users.get(uid) ?? null;
}

export function updateDemoOwnProfile(
  uid: string,
  updates: {
    fullName: string;
    universityId: string;
    department: string;
    preferredLanguage: SupportedLanguage;
  }
): UserProfile | null {
  const existing = store.users.get(uid);
  if (!existing) return null;
  const updated: UserProfile = {
    ...existing,
    fullName: updates.fullName.trim().slice(0, 120) || existing.fullName,
    universityId: updates.universityId.trim().slice(0, 40),
    department: updates.department.trim().slice(0, 120) || existing.department,
    preferredLanguage: updates.preferredLanguage === 'hi' ? 'hi' : 'en',
    updatedAt: new Date(),
  };
  store.users.set(uid, updated);
  saveStoreToDisk();
  return updated;
}

function canViewGrievance(g: Grievance, session: DemoSessionClaims): boolean {
  if (session.role === 'ADMIN') return true;
  if (session.role === 'STAFF') return g.assignedStaffId === session.uid;
  return g.studentId === session.uid;
}

export function demoListGrievances(session: DemoSessionClaims): Grievance[] {
  return Array.from(store.grievances.values())
    .filter((g) => canViewGrievance(g, session))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function demoTrackGrievance(
  code: string,
  session: DemoSessionClaims
): Grievance | null {
  const normalized = code.trim().toUpperCase();
  for (const g of store.grievances.values()) {
    if (g.trackingCode.toUpperCase() === normalized && canViewGrievance(g, session)) {
      return g;
    }
  }
  return null;
}

export function demoGetGrievanceDetail(
  grievanceId: string,
  session: DemoSessionClaims
):
  | {
      grievance: Grievance;
      privateIdentity: PrivateReporterIdentity | null;
      messages: GrievanceMessage[];
      history: StatusHistoryEntry[];
      attachments: GrievanceAttachment[];
      feedback: GrievanceFeedback | null;
    }
  | null {
  const g = store.grievances.get(grievanceId);
  if (!g || !canViewGrievance(g, session)) return null;

  // Enforce strict confidential identity isolation from staff
  const privateIdentity =
    session.role === 'ADMIN' || session.role === 'STUDENT'
      ? store.privateIdentities.get(grievanceId) ?? null
      : null;

  const allMsgs = store.messages.get(grievanceId) ?? [];
  const visibleMsgs =
    session.role === 'STUDENT'
      ? allMsgs.filter((m) => m.messageType !== 'internal_note')
      : allMsgs;

  return {
    grievance: g,
    privateIdentity,
    messages: [...visibleMsgs].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    history: [...(store.history.get(grievanceId) ?? [])].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
    ),
    attachments: [...(store.attachments.get(grievanceId) ?? [])],
    feedback: store.feedback.get(grievanceId) ?? null,
  };
}

export function demoSubmitGrievance(
  session: DemoSessionClaims,
  rawBody: Record<string, unknown>
): { ok: true; grievance: Grievance } | { ok: false; status: number; error: string } {
  const parsed = grievanceSubmissionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues[0]?.message || 'Invalid submission.' };
  }

  const userProfile = store.users.get(session.uid);
  const fullName = userProfile?.fullName || session.fullName;
  const email = userProfile?.email || session.email;
  const universityId = userProfile?.universityId || session.universityId || 'GLA-STU';

  store.sequenceNumber += 1;
  const year = new Date().getFullYear();
  const trackingCode = `GLA-${year}-${String(store.sequenceNumber).padStart(4, '0')}`;
  const grievanceId = crypto.randomUUID();

  const expectedResolutionHours = Math.min(
    720,
    Math.max(1, Number(rawBody.expectedResolutionHours || 48))
  );
  const now = new Date();
  const dueAt = new Date(now.getTime() + expectedResolutionHours * 3600_000);
  const reporterLabel = parsed.data.isConfidential ? 'Confidential Reporter' : fullName;

  const grievance: Grievance = {
    id: grievanceId,
    trackingCode,
    studentId: session.uid,
    reporterLabel,
    category: parsed.data.category,
    department: parsed.data.department,
    title: parsed.data.title,
    description: parsed.data.description,
    location: parsed.data.location || null,
    status: 'SUBMITTED',
    priority: parsed.data.priority,
    isConfidential: parsed.data.isConfidential,
    isEscalated: false,
    escalatedAt: null,
    assignedStaffId: null,
    assignedStaffName: null,
    aiSummary: typeof rawBody.aiSummary === 'string' ? rawBody.aiSummary.slice(0, 500) : null,
    aiSuggestedCategory:
      typeof rawBody.aiSuggestedCategory === 'string'
        ? rawBody.aiSuggestedCategory.slice(0, 80)
        : null,
    aiSuggestedPriority:
      rawBody.aiSuggestedPriority === 'LOW' ||
      rawBody.aiSuggestedPriority === 'MEDIUM' ||
      rawBody.aiSuggestedPriority === 'HIGH' ||
      rawBody.aiSuggestedPriority === 'URGENT'
        ? rawBody.aiSuggestedPriority
        : null,
    aiUrgencyFlag: Boolean(rawBody.aiUrgencyFlag),
    dueAt,
    resolvedAt: null,
    reopenDeadlineAt: null,
    createdAt: now,
    updatedAt: now,
  };

  store.grievances.set(grievanceId, grievance);
  store.privateIdentities.set(grievanceId, {
    studentId: session.uid,
    fullName,
    email,
    universityId,
  });

  store.history.set(grievanceId, [
    {
      id: crypto.randomUUID(),
      grievanceId,
      previousStatus: null,
      newStatus: 'SUBMITTED',
      changedByUid: session.uid,
      changedByName: reporterLabel,
      changedByRole: 'STUDENT',
      remarks: `Grievance submitted under ${parsed.data.category}.`,
      createdAt: now,
    },
  ]);

  store.messages.set(grievanceId, [
    {
      id: crypto.randomUUID(),
      grievanceId,
      authorId: 'system',
      authorName: 'GLA Grievance Cell',
      authorRole: 'SYSTEM',
      body: `Acknowledgement: Grievance ${trackingCode} has been received and logged for review. Expected response within ${expectedResolutionHours} hours.`,
      messageType: 'system_message',
      createdAt: now,
    },
  ]);

  const incomingAtts = Array.isArray(rawBody.attachments) ? rawBody.attachments.slice(0, 3) : [];
  const savedAtts: GrievanceAttachment[] = [];
  for (const att of incomingAtts) {
    if (
      att &&
      typeof att.filename === 'string' &&
      typeof att.fileType === 'string' &&
      typeof att.fileSize === 'number' &&
      typeof att.dataBase64 === 'string'
    ) {
      savedAtts.push({
        id: crypto.randomUUID(),
        grievanceId,
        uploadedBy: session.uid,
        originalFilename: att.filename.slice(0, 180),
        fileType: att.fileType as GrievanceAttachment['fileType'],
        fileSize: att.fileSize,
        dataBase64: att.dataBase64,
        createdAt: now,
      });
    }
  }
  store.attachments.set(grievanceId, savedAtts);

  store.notifications.unshift({
    id: crypto.randomUUID(),
    recipientId: session.uid,
    grievanceId,
    trackingCode,
    title: `Grievance Submitted (${trackingCode})`,
    body: `Your grievance "${parsed.data.title.slice(0, 70)}" has been logged under ${parsed.data.category}.`,
    type: 'SUBMITTED',
    isRead: false,
    createdAt: now,
  });

  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    actorId: session.uid,
    actorName: reporterLabel,
    action: 'GRIEVANCE_SUBMITTED',
    entityType: 'grievance',
    entityId: grievanceId,
    details: `Tracking ${trackingCode} created in ${parsed.data.category}.`,
    createdAt: now,
  });

  saveStoreToDisk();
  return { ok: true, grievance };
}

export function demoPostMessage(
  grievanceId: string,
  session: DemoSessionClaims,
  rawBody: Record<string, unknown>
): { ok: true } | { ok: false; status: number; error: string } {
  const g = store.grievances.get(grievanceId);
  if (!g || !canViewGrievance(g, session)) {
    return { ok: false, status: 403, error: 'Not authorized to message on this grievance.' };
  }
  const parsed = messageSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues[0]?.message || 'Invalid message.' };
  }
  if (session.role === 'STUDENT' && parsed.data.messageType !== 'student_message') {
    return { ok: false, status: 403, error: 'Students may only post public student replies.' };
  }

  const profile = store.users.get(session.uid);
  const actorName = profile?.fullName || session.fullName;
  const displayAuthor =
    session.role === 'STUDENT' && g.isConfidential ? 'Confidential Reporter' : actorName;
  const now = new Date();

  const list = store.messages.get(grievanceId) ?? [];
  list.push({
    id: crypto.randomUUID(),
    grievanceId,
    authorId: session.uid,
    authorName: displayAuthor,
    authorRole: session.role,
    body: parsed.data.body,
    messageType: parsed.data.messageType as MessageType,
    createdAt: now,
  });
  store.messages.set(grievanceId, list);

  if (parsed.data.messageType !== 'internal_note') {
    const recipientId = session.role === 'STUDENT' ? g.assignedStaffId : g.studentId;
    if (recipientId && recipientId !== session.uid) {
      store.notifications.unshift({
        id: crypto.randomUUID(),
        recipientId,
        grievanceId,
        trackingCode: g.trackingCode,
        title: `New message on ${g.trackingCode}`,
        body: `${displayAuthor}: ${parsed.data.body.slice(0, 110)}`,
        type: 'MESSAGE',
        isRead: false,
        createdAt: now,
      });
    }
  }

  saveStoreToDisk();
  return { ok: true };
}

export function demoAddAttachment(
  grievanceId: string,
  session: DemoSessionClaims,
  att: { filename: string; fileType: GrievanceAttachment['fileType']; fileSize: number; dataBase64: string }
): { ok: true } | { ok: false; status: number; error: string } {
  const g = store.grievances.get(grievanceId);
  if (!g || !canViewGrievance(g, session)) {
    return { ok: false, status: 403, error: 'Not authorized to upload evidence to this grievance.' };
  }
  const existing = store.attachments.get(grievanceId) ?? [];
  existing.push({
    id: crypto.randomUUID(),
    grievanceId,
    uploadedBy: session.uid,
    originalFilename: att.filename.slice(0, 180),
    fileType: att.fileType,
    fileSize: att.fileSize,
    dataBase64: att.dataBase64,
    createdAt: new Date(),
  });
  store.attachments.set(grievanceId, existing);
  saveStoreToDisk();
  return { ok: true };
}

export function demoTransitionStatus(
  grievanceId: string,
  session: DemoSessionClaims,
  params: { newStatus: GrievanceStatus; remarks: string; newPriority?: GrievancePriority }
): { ok: true } | { ok: false; status: number; error: string } {
  const g = store.grievances.get(grievanceId);
  if (!g || !canViewGrievance(g, session)) {
    return { ok: false, status: 403, error: 'Not authorized to update this grievance.' };
  }
  const check = canTransitionStatus(g.status, params.newStatus, session.role, g.reopenDeadlineAt);
  if (!check.allowed) {
    return { ok: false, status: 400, error: check.reason || 'Status transition not allowed.' };
  }

  const now = new Date();
  const prevStatus = g.status;
  const profile = store.users.get(session.uid);
  const actorName = profile?.fullName || session.fullName;
  const displayActor =
    session.role === 'STUDENT' && g.isConfidential ? 'Confidential Reporter' : actorName;

  g.status = params.newStatus;
  g.updatedAt = now;
  if (session.role !== 'STUDENT' && params.newPriority) {
    g.priority = params.newPriority;
  }
  if (params.newStatus === 'RESOLVED') {
    g.resolvedAt = now;
    g.reopenDeadlineAt = new Date(now.getTime() + REOPEN_WINDOW_DAYS * 24 * 3600_000);
  }

  const remarksClean = params.remarks.trim().slice(0, 500) || `Status updated to ${params.newStatus}.`;
  const hist = store.history.get(grievanceId) ?? [];
  hist.push({
    id: crypto.randomUUID(),
    grievanceId,
    previousStatus: prevStatus,
    newStatus: params.newStatus,
    changedByUid: session.uid,
    changedByName: displayActor,
    changedByRole: session.role,
    remarks: remarksClean,
    createdAt: now,
  });
  store.history.set(grievanceId, hist);

  const msgs = store.messages.get(grievanceId) ?? [];
  msgs.push({
    id: crypto.randomUUID(),
    grievanceId,
    authorId: session.uid,
    authorName: 'System Timeline',
    authorRole: 'SYSTEM',
    body: `Status changed from ${prevStatus} to ${params.newStatus} — "${remarksClean}"`,
    messageType: 'system_message',
    createdAt: now,
  });
  store.messages.set(grievanceId, msgs);

  const recipientId = session.role === 'STUDENT' ? g.assignedStaffId : g.studentId;
  if (recipientId && recipientId !== session.uid) {
    store.notifications.unshift({
      id: crypto.randomUUID(),
      recipientId,
      grievanceId,
      trackingCode: g.trackingCode,
      title: `${g.trackingCode} updated to ${params.newStatus.replace('_', ' ')}`,
      body: remarksClean,
      type: 'STATUS_CHANGE',
      isRead: false,
      createdAt: now,
    });
  }

  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    actorId: session.uid,
    actorName: displayActor,
    action: `STATUS_${params.newStatus}`,
    entityType: 'grievance',
    entityId: grievanceId,
    details: `${g.trackingCode}: ${prevStatus} -> ${params.newStatus}`,
    createdAt: now,
  });

  saveStoreToDisk();
  return { ok: true };
}

export function demoAssignStaff(
  grievanceId: string,
  session: DemoSessionClaims,
  staffUid: string,
  remarks?: string
): { ok: true } | { ok: false; status: number; error: string } {
  if (session.role !== 'ADMIN') {
    return { ok: false, status: 403, error: 'Only Administrators can assign staff.' };
  }
  const g = store.grievances.get(grievanceId);
  const staff = store.staffDirectory.get(staffUid);
  if (!g || !staff) {
    return { ok: false, status: 404, error: 'Grievance or staff member not found.' };
  }

  const now = new Date();
  const prevStatus = g.status;
  const nextStatus: GrievanceStatus =
    g.status === 'SUBMITTED' || g.status === 'ACKNOWLEDGED' || g.status === 'UNDER_REVIEW'
      ? 'ASSIGNED'
      : g.status;
  const adminName = store.users.get(session.uid)?.fullName || session.fullName;

  g.assignedStaffId = staff.uid;
  g.assignedStaffName = staff.fullName;
  g.department = staff.department;
  g.status = nextStatus;
  g.updatedAt = now;

  const hist = store.history.get(grievanceId) ?? [];
  hist.push({
    id: crypto.randomUUID(),
    grievanceId,
    previousStatus: prevStatus,
    newStatus: nextStatus,
    changedByUid: session.uid,
    changedByName: adminName,
    changedByRole: 'ADMIN',
    remarks: remarks?.trim() || `Assigned to ${staff.fullName} (${staff.department}).`,
    createdAt: now,
  });
  store.history.set(grievanceId, hist);

  store.notifications.unshift(
    {
      id: crypto.randomUUID(),
      recipientId: g.studentId,
      grievanceId,
      trackingCode: g.trackingCode,
      title: `Staff Assigned (${g.trackingCode})`,
      body: `Assigned to ${staff.department} coordinator for investigation.`,
      type: 'ASSIGNMENT',
      isRead: false,
      createdAt: now,
    },
    {
      id: crypto.randomUUID(),
      recipientId: staff.uid,
      grievanceId,
      trackingCode: g.trackingCode,
      title: `New Case Assigned (${g.trackingCode})`,
      body: `${g.title.slice(0, 80)} · Priority: ${g.priority}`,
      type: 'ASSIGNMENT',
      isRead: false,
      createdAt: now,
    }
  );

  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    actorId: session.uid,
    actorName: adminName,
    action: 'STAFF_ASSIGNED',
    entityType: 'grievance',
    entityId: grievanceId,
    details: `${g.trackingCode} assigned to ${staff.fullName} (${staff.uid})`,
    createdAt: now,
  });

  saveStoreToDisk();
  return { ok: true };
}

export function demoEscalateCase(
  grievanceId: string,
  session: DemoSessionClaims,
  reason: string
): { ok: true } | { ok: false; status: number; error: string } {
  if (session.role !== 'ADMIN') {
    return { ok: false, status: 403, error: 'Only Administrators can escalate grievances.' };
  }
  const g = store.grievances.get(grievanceId);
  if (!g) return { ok: false, status: 404, error: 'Grievance not found.' };

  const now = new Date();
  const adminName = store.users.get(session.uid)?.fullName || session.fullName;
  g.isEscalated = true;
  g.escalatedAt = now;
  g.priority = 'URGENT';
  g.updatedAt = now;

  const msgs = store.messages.get(grievanceId) ?? [];
  msgs.push({
    id: crypto.randomUUID(),
    grievanceId,
    authorId: session.uid,
    authorName: 'Escalation Monitor',
    authorRole: 'SYSTEM',
    body: `Case flagged as Escalated by ${adminName}: ${reason}`,
    messageType: 'system_message',
    createdAt: now,
  });
  store.messages.set(grievanceId, msgs);

  if (g.assignedStaffId) {
    store.notifications.unshift({
      id: crypto.randomUUID(),
      recipientId: g.assignedStaffId,
      grievanceId,
      trackingCode: g.trackingCode,
      title: `Escalated Case (${g.trackingCode})`,
      body: reason,
      type: 'ESCALATION',
      isRead: false,
      createdAt: now,
    });
  }

  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    actorId: session.uid,
    actorName: adminName,
    action: 'CASE_ESCALATED',
    entityType: 'grievance',
    entityId: grievanceId,
    details: `${g.trackingCode} flagged escalated: ${reason}`,
    createdAt: now,
  });

  saveStoreToDisk();
  return { ok: true };
}

export function demoSubmitFeedback(
  grievanceId: string,
  session: DemoSessionClaims,
  rawBody: Record<string, unknown>
): { ok: true } | { ok: false; status: number; error: string } {
  const g = store.grievances.get(grievanceId);
  if (!g || g.studentId !== session.uid) {
    return { ok: false, status: 403, error: 'Only the reporting student can submit feedback.' };
  }
  if (store.feedback.has(grievanceId)) {
    return { ok: false, status: 409, error: 'Feedback has already been recorded for this grievance.' };
  }
  const parsed = feedbackSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { ok: false, status: 400, error: parsed.error.issues[0]?.message || 'Invalid rating.' };
  }
  store.feedback.set(grievanceId, {
    grievanceId,
    studentId: session.uid,
    rating: parsed.data.rating,
    comments: parsed.data.comments,
    createdAt: new Date(),
  });
  saveStoreToDisk();
  return { ok: true };
}

export function demoListNotifications(uid: string): AppNotification[] {
  return store.notifications
    .filter((n) => n.recipientId === uid)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export function demoMarkNotificationsRead(uid: string, notificationIds: string[]): void {
  const set = new Set(notificationIds);
  let changed = false;
  for (const n of store.notifications) {
    if (n.recipientId === uid && set.has(n.id) && !n.isRead) {
      n.isRead = true;
      changed = true;
    }
  }
  if (changed) saveStoreToDisk();
}

export function demoListCategories(): GrievanceCategory[] {
  return Array.from(store.categories.values());
}

export function demoSaveCategory(
  session: DemoSessionClaims,
  category: GrievanceCategory
): { ok: true } | { ok: false; status: number; error: string } {
  if (session.role !== 'ADMIN') {
    return { ok: false, status: 403, error: 'Admin access required.' };
  }
  store.categories.set(category.id, category);
  saveStoreToDisk();
  return { ok: true };
}

export function demoListStaffDirectory(): StaffDirectoryEntry[] {
  return Array.from(store.staffDirectory.values());
}

export function demoListUsers(session: DemoSessionClaims): UserProfile[] | null {
  if (session.role !== 'ADMIN') return null;
  return Array.from(store.users.values());
}

export function demoAdminUpdateRole(
  targetUid: string,
  newRole: UserRole,
  session: DemoSessionClaims
): { ok: true } | { ok: false; status: number; error: string } {
  if (session.role !== 'ADMIN') {
    return { ok: false, status: 403, error: 'Admin access required.' };
  }
  const target = store.users.get(targetUid);
  if (!target) return { ok: false, status: 404, error: 'User not found.' };

  const prevRole = target.role;
  target.role = newRole;
  target.updatedAt = new Date();
  if (newRole === 'STAFF') {
    store.staffDirectory.set(target.uid, {
      uid: target.uid,
      fullName: target.fullName,
      department: target.department || 'Computer Engineering & Applications',
      designation: 'Department Grievance Coordinator',
      isActive: true,
    });
  }

  const adminName = store.users.get(session.uid)?.fullName || session.fullName;
  store.auditLogs.unshift({
    id: crypto.randomUUID(),
    actorId: session.uid,
    actorName: adminName,
    action: 'USER_ROLE_UPDATED',
    entityType: 'user',
    entityId: target.uid,
    details: `${target.email} role changed from ${prevRole} to ${newRole}`,
    createdAt: new Date(),
  });

  saveStoreToDisk();
  return { ok: true };
}

export function demoListAuditLogs(session: DemoSessionClaims): AuditLog[] | null {
  if (session.role !== 'ADMIN') return null;
  return [...store.auditLogs].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}
