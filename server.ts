import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEMO_PERSONAS,
  MAX_ATTACHMENT_BYTES,
  REOPEN_WINDOW_DAYS,
} from './src/shared/constants.ts';
import type { GrievanceCategory, GrievancePriority, GrievanceStatus, UserRole } from './src/shared/types.ts';
import { isValidUniversityEmail, validateAttachmentBytes } from './src/shared/validation.ts';
import {
  answerFaqWithGemini,
  checkDuplicatesWithGemini,
  classifyGrievanceWithGemini,
  draftStaffResponseWithGemini,
  isAiConfigured,
} from './src/server/aiService.ts';
import {
  claimFirstRunDemoPasscode,
  DEMO_LOGIN_ACCOUNTS,
  demoAddAttachment,
  demoAdminUpdateRole,
  demoAssignStaff,
  demoEscalateCase,
  demoGetGrievanceDetail,
  demoListAuditLogs,
  demoListCategories,
  demoListGrievances,
  demoListNotifications,
  demoListStaffDirectory,
  demoListUsers,
  demoMarkNotificationsRead,
  demoPostMessage,
  demoSaveCategory,
  demoSubmitFeedback,
  demoSubmitGrievance,
  demoTrackGrievance,
  demoTransitionStatus,
  getDemoPasscodeSource,
  getDemoUserProfile,
  isDemoPasscodeConfigured,
  issueDemoSessionToken,
  updateDemoOwnProfile,
  verifyDemoPasscode,
  verifyDemoSessionToken,
  type DemoSessionClaims,
} from './src/server/demoStore.ts';
import { adminAuth } from './src/server/firebaseAdmin.ts';

const PORT =
  process.env.NODE_ENV === 'production'
    ? Number(process.env.PORT || 3000)
    : Number(process.env.DEFAULT_APP_PORT || 3000);
const ALLOWED_EMAIL_DOMAIN = (process.env.ALLOWED_EMAIL_DOMAIN || 'gla.ac.in')
  .trim()
  .toLowerCase()
  .replace(/^@+/, '');
const DEMO_MODE_ENABLED = process.env.DEMO_MODE === 'true';
const DEMO_LOGIN_ENABLED = process.env.ENABLE_DEMO_LOGIN !== 'false';
const ATTACHMENT_SIGNING_SECRET =
  process.env.ATTACHMENT_SIGNING_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
  demoUser?: DemoSessionClaims;
  authUid?: string;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait a minute.' },
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI request rate limit reached. Please wait a moment.' },
});

const uploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many file uploads. Please wait a minute.' },
});

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing authentication token.' });
  }

  if (DEMO_LOGIN_ENABLED && token.startsWith('demo.')) {
    const claims = verifyDemoSessionToken(token);
    if (!claims) {
      return res.status(401).json({ error: 'Invalid or expired demo session. Please sign in again.' });
    }
    req.demoUser = claims;
    req.authUid = claims.uid;
    return next();
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email || !decoded.email_verified) {
      return res.status(403).json({ error: 'Verified university email address is required.' });
    }
    const isAllowed =
      isValidUniversityEmail(decoded.email, ALLOWED_EMAIL_DOMAIN) ||
      decoded.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    if (!isAllowed) {
      return res.status(403).json({
        error: `Access restricted to @${ALLOWED_EMAIL_DOMAIN} university Google accounts.`,
      });
    }
    req.user = decoded;
    req.authUid = decoded.uid;
    return next();
  } catch (err) {
    console.error('Token verification failed:', err);
    return res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
  }
}

function requireDemoSession(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!DEMO_LOGIN_ENABLED) {
    return res.status(403).json({ error: 'Demo ID/password login is disabled.' });
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Demo session token required.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const claims = verifyDemoSessionToken(token);
  if (!claims) {
    return res.status(401).json({ error: 'Invalid or expired demo session.' });
  }
  req.demoUser = claims;
  req.authUid = claims.uid;
  return next();
}

// Public safe runtime configuration (no secrets exposed)
app.get('/api/config', (_req, res) => {
  res.json({
    allowedEmailDomain: ALLOWED_EMAIL_DOMAIN,
    demoMode: DEMO_MODE_ENABLED,
    demoLoginEnabled: DEMO_LOGIN_ENABLED,
    demoPasscodeConfigured: isDemoPasscodeConfigured(),
    demoPasscodeSource: getDemoPasscodeSource(),
    demoAccounts: DEMO_LOGIN_ENABLED
      ? DEMO_LOGIN_ACCOUNTS.map((a) => ({
          loginId: a.loginId,
          role: a.role,
          label: a.label,
          department: a.department,
        }))
      : [],
    aiConfigured: isAiConfigured(),
    reopenWindowDays: REOPEN_WINDOW_DAYS,
    maxAttachmentBytes: MAX_ATTACHMENT_BYTES,
  });
});

// One-time first-run demo passcode setup + login (locks automatically once configured)
const demoBootstrapSchema = z.object({
  loginId: z.string().trim().min(3).max(40),
  password: z.string().trim().min(6).max(64),
  expectedRole: z.enum(['STUDENT', 'STAFF', 'ADMIN']).optional(),
});

app.post('/api/auth/demo-bootstrap', authLimiter, (req, res) => {
  if (!DEMO_LOGIN_ENABLED) {
    return res.status(403).json({ error: 'Demo login is disabled.' });
  }
  const parsed = demoBootstrapSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Enter a valid Login ID and a password (6–64 chars).' });
  }

  const normalizedId = parsed.data.loginId.trim().toUpperCase();
  const account = DEMO_LOGIN_ACCOUNTS.find((a) => a.loginId.toUpperCase() === normalizedId);
  if (!account) {
    return res.status(404).json({ error: 'Unknown Demo Login ID. Choose a valid Student, Staff, or Admin ID.' });
  }
  if (parsed.data.expectedRole && account.role !== parsed.data.expectedRole) {
    return res.status(403).json({
      error: `ID ${account.loginId} belongs to a ${account.role} account, not ${parsed.data.expectedRole}.`,
    });
  }

  const claim = claimFirstRunDemoPasscode(parsed.data.password);
  if (!claim.ok) {
    return res.status(409).json({ error: claim.error });
  }

  const profile = getDemoUserProfile(account.uid)!;
  const token = issueDemoSessionToken(profile, account.loginId);
  return res.json({ token, user: profile, demoPasscodeConfigured: true });
});

// Verify Dummy ID + Password for Student, Staff, or Admin demo sessions
const demoLoginSchema = z.object({
  loginId: z.string().trim().min(3).max(40),
  password: z.string().trim().min(1).max(64),
  expectedRole: z.enum(['STUDENT', 'STAFF', 'ADMIN']).optional(),
});

app.post('/api/auth/demo-login', authLimiter, (req, res) => {
  if (!DEMO_LOGIN_ENABLED) {
    return res.status(403).json({ error: 'Demo login is disabled.' });
  }
  if (!isDemoPasscodeConfigured()) {
    return res.status(400).json({ error: 'Please set a first-run demo password to initialize preview access.' });
  }

  const parsed = demoLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Login ID and password are required.' });
  }

  if (!verifyDemoPasscode(parsed.data.password)) {
    return res.status(401).json({ error: 'Invalid Login ID or password.' });
  }

  const normalizedId = parsed.data.loginId.trim().toUpperCase();
  const account = DEMO_LOGIN_ACCOUNTS.find((a) => a.loginId.toUpperCase() === normalizedId);
  if (!account) {
    return res.status(401).json({ error: 'Invalid Login ID or password.' });
  }

  if (parsed.data.expectedRole && account.role !== parsed.data.expectedRole) {
    return res.status(403).json({
      error: `ID ${account.loginId} belongs to a ${account.role} account, not ${parsed.data.expectedRole}.`,
    });
  }

  const profile = getDemoUserProfile(account.uid)!;
  const token = issueDemoSessionToken(profile, account.loginId);
  return res.json({ token, user: profile });
});

// Verify Firebase ID token & @gla.ac.in university domain server-side
app.post('/api/auth/session', authLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.demoUser) {
    const profile = getDemoUserProfile(req.demoUser.uid);
    return res.json({
      uid: req.demoUser.uid,
      email: req.demoUser.email,
      name: profile?.fullName || req.demoUser.fullName,
      emailVerified: true,
      isBootstrappedAdmin: req.demoUser.role === 'ADMIN',
      demoMode: false,
      authMode: 'demo',
    });
  }

  const user = req.user!;
  const isBootstrappedAdmin =
    (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  return res.json({
    uid: user.uid,
    email: user.email,
    name: user.name || user.email?.split('@')[0] || 'GLA Member',
    emailVerified: Boolean(user.email_verified),
    isBootstrappedAdmin,
    demoMode: DEMO_MODE_ENABLED,
    authMode: 'firebase',
  });
});

// Demo personas strictly gated behind DEMO_MODE=true and authenticated Google admin session
app.get('/api/demo/personas', authLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  if (!DEMO_MODE_ENABLED) {
    return res.status(403).json({ error: 'Demo mode is disabled in this environment.' });
  }
  const email = (req.user?.email || '').toLowerCase();
  if (email !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return res.status(403).json({ error: 'Demo persona switching is limited to authorized preview testers.' });
  }
  return res.json({ personas: DEMO_PERSONAS });
});

// ---------------------------------------------------------------------------
// Demo Portal REST API (Active only when signed in via Dummy ID + Password)
// ---------------------------------------------------------------------------

app.patch('/api/demo-portal/profile', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(1).max(120),
    universityId: z.string().trim().max(40),
    department: z.string().trim().min(2).max(120),
    preferredLanguage: z.enum(['en', 'hi']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid profile update payload.' });
  }
  const updated = updateDemoOwnProfile(req.demoUser!.uid, parsed.data);
  if (!updated) return res.status(404).json({ error: 'User profile not found.' });
  return res.json({ profile: updated });
});

app.get('/api/demo-portal/grievances', requireDemoSession, (req: AuthenticatedRequest, res) => {
  return res.json({ grievances: demoListGrievances(req.demoUser!) });
});

app.get('/api/demo-portal/grievances/track/:code', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const grievance = demoTrackGrievance(String(req.params.code || ''), req.demoUser!);
  return res.json({ grievance });
});

app.get('/api/demo-portal/grievances/:id', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const bundle = demoGetGrievanceDetail(String(req.params.id || ''), req.demoUser!);
  if (!bundle) {
    return res.status(404).json({ error: 'Grievance not found or unauthorized.' });
  }
  return res.json({ bundle });
});

app.post('/api/demo-portal/grievances', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const result = demoSubmitGrievance(req.demoUser!, req.body || {});
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(201).json({ grievance: result.grievance });
});

app.post('/api/demo-portal/grievances/:id/messages', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const result = demoPostMessage(String(req.params.id || ''), req.demoUser!, req.body || {});
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(201).json({ ok: true });
});

app.post('/api/demo-portal/grievances/:id/attachments', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    filename: z.string().trim().min(1).max(180),
    fileType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
    fileSize: z.number().int().positive().max(MAX_ATTACHMENT_BYTES),
    dataBase64: z.string().min(4).max(1_050_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid attachment payload.' });
  }
  const result = demoAddAttachment(String(req.params.id || ''), req.demoUser!, parsed.data);
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(201).json({ ok: true });
});

app.post('/api/demo-portal/grievances/:id/status', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    newStatus: z.enum([
      'SUBMITTED',
      'ACKNOWLEDGED',
      'UNDER_REVIEW',
      'ASSIGNED',
      'IN_PROGRESS',
      'AWAITING_STUDENT',
      'RESOLVED',
      'CLOSED',
      'REOPENED',
    ]),
    remarks: z.string().max(500).default(''),
    newPriority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid status update payload.' });
  }
  const result = demoTransitionStatus(String(req.params.id || ''), req.demoUser!, {
    newStatus: parsed.data.newStatus as GrievanceStatus,
    remarks: parsed.data.remarks,
    newPriority: parsed.data.newPriority as GrievancePriority | undefined,
  });
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.json({ ok: true });
});

app.post('/api/demo-portal/grievances/:id/assign', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    staffUid: z.string().min(1).max(128),
    remarks: z.string().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid assignment payload.' });
  }
  const result = demoAssignStaff(
    String(req.params.id || ''),
    req.demoUser!,
    parsed.data.staffUid,
    parsed.data.remarks
  );
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.json({ ok: true });
});

app.post('/api/demo-portal/grievances/:id/escalate', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const schema = z.object({ reason: z.string().trim().min(2).max(500) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Escalation reason is required.' });
  }
  const result = demoEscalateCase(
    String(req.params.id || ''),
    req.demoUser!,
    parsed.data.reason
  );
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.json({ ok: true });
});

app.post('/api/demo-portal/grievances/:id/feedback', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const result = demoSubmitFeedback(String(req.params.id || ''), req.demoUser!, req.body || {});
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(201).json({ ok: true });
});

app.get('/api/demo-portal/notifications', requireDemoSession, (req: AuthenticatedRequest, res) => {
  return res.json({ notifications: demoListNotifications(req.demoUser!.uid) });
});

app.post('/api/demo-portal/notifications/read', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const schema = z.object({ ids: z.array(z.string().max(128)).max(50) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid notification IDs.' });
  demoMarkNotificationsRead(req.demoUser!.uid, parsed.data.ids);
  return res.json({ ok: true });
});

app.get('/api/demo-portal/categories', requireDemoSession, (_req, res) => {
  return res.json({ categories: demoListCategories() });
});

app.post('/api/demo-portal/categories', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    id: z.string().min(1).max(64),
    name: z.string().min(2).max(80),
    department: z.string().min(2).max(120),
    defaultPriority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
    expectedResolutionHours: z.number().int().min(1).max(720),
    escalationThresholdHours: z.number().int().min(1).max(720),
    isActive: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid category payload.' });
  const result = demoSaveCategory(req.demoUser!, parsed.data as GrievanceCategory);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  return res.json({ ok: true });
});

app.get('/api/demo-portal/staff', requireDemoSession, (_req, res) => {
  return res.json({ staff: demoListStaffDirectory() });
});

app.get('/api/demo-portal/users', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const users = demoListUsers(req.demoUser!);
  if (!users) return res.status(403).json({ error: 'Admin access required.' });
  return res.json({ users });
});

app.post('/api/demo-portal/users/:uid/role', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const schema = z.object({ role: z.enum(['STUDENT', 'STAFF', 'ADMIN']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid role.' });
  const result = demoAdminUpdateRole(
    String(req.params.uid || ''),
    parsed.data.role as UserRole,
    req.demoUser!
  );
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  return res.json({ ok: true });
});

app.get('/api/demo-portal/audit-logs', requireDemoSession, (req: AuthenticatedRequest, res) => {
  const logs = demoListAuditLogs(req.demoUser!);
  if (!logs) return res.status(403).json({ error: 'Admin access required.' });
  return res.json({ logs });
});

// ---------------------------------------------------------------------------
// Attachment & AI Endpoints (Shared between Firebase & Demo Sessions)
// ---------------------------------------------------------------------------

const attachmentValidateSchema = z.object({
  filename: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().max(100),
  base64Data: z.string().min(4).max(1_050_000),
});

app.post('/api/attachments/validate', uploadLimiter, requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = attachmentValidateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid attachment payload.' });
  }

  const { filename, mimeType, base64Data } = parsed.data;
  const buffer = Buffer.from(base64Data, 'base64');
  const result = validateAttachmentBytes(new Uint8Array(buffer), mimeType);

  if (!result.valid) {
    return res.status(400).json({ error: result.error });
  }

  const sanitizedFilename =
    path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'evidence';
  const digest = crypto
    .createHmac('sha256', ATTACHMENT_SIGNING_SECRET)
    .update(`${req.authUid!}:${sanitizedFilename}:${result.detectedMime}:${buffer.length}`)
    .digest('hex');

  return res.json({
    valid: true,
    sanitizedFilename,
    detectedMime: result.detectedMime,
    fileSize: buffer.length,
    integrityDigest: digest,
  });
});

// AI: Classification & priority suggestion at grievance submission (graceful fallback)
const classifyBodySchema = z.object({
  title: z.string().trim().min(5).max(160),
  description: z.string().trim().min(20).max(4000),
  location: z.string().trim().max(160).optional().nullable(),
});

app.post('/api/ai/classify', aiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = classifyBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
      fallback: true,
      message: 'Provide at least a 5-character title and 20-character description for AI triage.',
    });
  }
  const result = await classifyGrievanceWithGemini(parsed.data);
  return res.json(result);
});

// AI: Staff response draft assistant (human approval required before sending)
const staffDraftBodySchema = z.object({
  title: z.string().trim().min(3).max(160),
  category: z.string().trim().min(2).max(80),
  status: z.string().trim().min(2).max(32),
  recentNotes: z.array(z.string().max(600)).max(8).default([]),
  goal: z.string().trim().min(3).max(300),
});

app.post('/api/ai/staff-draft', aiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = staffDraftBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, message: 'Invalid draft request.' });
  }
  const result = await draftStaffResponseWithGemini(parsed.data);
  return res.json(result);
});

// AI: Duplicate check over pre-filtered same-category anonymized candidates
const duplicateCheckSchema = z.object({
  title: z.string().trim().min(5).max(160),
  description: z.string().trim().min(20).max(2000),
  candidates: z
    .array(
      z.object({
        trackingCode: z.string().max(32),
        title: z.string().max(160),
        location: z.string().max(160).nullable(),
        status: z.string().max(32),
      })
    )
    .max(15),
});

app.post('/api/ai/duplicates', aiLimiter, requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = duplicateCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, message: 'Invalid duplicate check payload.' });
  }
  const result = await checkDuplicatesWithGemini(parsed.data);
  return res.json(result);
});

// AI: Public FAQ assistant grounded strictly in university policy
const faqBodySchema = z.object({
  question: z.string().trim().min(3).max(500),
});

app.post('/api/ai/faq', aiLimiter, async (req, res) => {
  const parsed = faqBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, answer: 'Please enter a short question (3–500 characters).' });
  }
  const result = await answerFaqWithGemini(parsed.data.question);
  return res.json(result);
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const hmrEnabled = process.env.ENABLE_HMR === 'true';

    if (!hmrEnabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  const search = parsed.search ? '&' + parsed.search.slice(1) : '';
  return pathname + '?' + queryToInject + search + (parsed.hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrEnabled ? { server: httpServer } : false,
        ws: hmrEnabled ? { server: httpServer } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`GLA University Grievance Portal running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
