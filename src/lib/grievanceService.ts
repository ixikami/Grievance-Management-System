import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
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
  UserProfile,
  UserRole,
} from '../shared/types.ts';
import { canTransitionStatus } from '../shared/validation.ts';
import { db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';

let demoTokenGetter: (() => string | null) | null = null;

export function setDemoSessionTokenGetter(getter: (() => string | null) | null): void {
  demoTokenGetter = getter;
}

function getActiveDemoToken(): string | null {
  return demoTokenGetter ? demoTokenGetter() : null;
}

async function demoApiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getActiveDemoToken();
  if (!token) {
    throw new Error('Demo session expired. Please sign in again.');
  }
  const res = await fetch(path, {
    cache: 'no-store',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json.error || `Request failed (${res.status})`);
  }
  return json as T;
}

function toDate(val: unknown): Date {
  if (val instanceof Timestamp) return val.toDate();
  if (val instanceof Date) return val;
  if (typeof val === 'string' || typeof val === 'number') return new Date(val);
  return new Date();
}

function toNullableDate(val: unknown): Date | null {
  if (!val) return null;
  return toDate(val);
}

function mapGrievance(data: Record<string, unknown>): Grievance {
  return {
    id: String(data.id),
    trackingCode: String(data.trackingCode),
    studentId: String(data.studentId),
    reporterLabel: String(data.reporterLabel || 'GLA Student'),
    category: String(data.category),
    department: String(data.department),
    title: String(data.title),
    description: String(data.description),
    location: data.location ? String(data.location) : null,
    status: data.status as GrievanceStatus,
    priority: data.priority as GrievancePriority,
    isConfidential: Boolean(data.isConfidential),
    isEscalated: Boolean(data.isEscalated),
    escalatedAt: toNullableDate(data.escalatedAt),
    assignedStaffId: data.assignedStaffId ? String(data.assignedStaffId) : null,
    assignedStaffName: data.assignedStaffName ? String(data.assignedStaffName) : null,
    aiSummary: data.aiSummary ? String(data.aiSummary) : null,
    aiSuggestedCategory: data.aiSuggestedCategory ? String(data.aiSuggestedCategory) : null,
    aiSuggestedPriority: data.aiSuggestedPriority
      ? (String(data.aiSuggestedPriority) as GrievancePriority)
      : null,
    aiUrgencyFlag: Boolean(data.aiUrgencyFlag),
    dueAt: toDate(data.dueAt),
    resolvedAt: toNullableDate(data.resolvedAt),
    reopenDeadlineAt: toNullableDate(data.reopenDeadlineAt),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function generateNextTrackingCode(): Promise<string> {
  const counterRef = doc(db, 'system_counters', 'grievance_sequence');
  const year = new Date().getFullYear();
  try {
    const seqNum = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      if (!snap.exists()) {
        tx.set(counterRef, {
          nextNumber: 1,
          updatedAt: serverTimestamp(),
        });
        return 1;
      }
      const current = Number(snap.data().nextNumber || 0);
      const next = current + 1;
      tx.update(counterRef, {
        nextNumber: next,
        updatedAt: serverTimestamp(),
      });
      return next;
    });
    return `GLA-${year}-${String(seqNum).padStart(4, '0')}`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'system_counters/grievance_sequence');
  }
}

export interface ValidatedAttachmentInput {
  filename: string;
  fileType: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  fileSize: number;
  dataBase64: string;
}

export interface CreateGrievancePayload {
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentUniversityId: string;
  category: string;
  department: string;
  title: string;
  description: string;
  location?: string | null;
  priority: GrievancePriority;
  isConfidential: boolean;
  expectedResolutionHours: number;
  aiSummary?: string | null;
  aiSuggestedCategory?: string | null;
  aiSuggestedPriority?: GrievancePriority | null;
  aiUrgencyFlag?: boolean;
  attachments?: ValidatedAttachmentInput[];
}

export async function submitGrievance(payload: CreateGrievancePayload): Promise<Grievance> {
  if (getActiveDemoToken()) {
    const res = await demoApiFetch<{ grievance: Record<string, unknown> }>(
      '/api/demo-portal/grievances',
      {
        method: 'POST',
        body: JSON.stringify({
          category: payload.category,
          department: payload.department,
          title: payload.title,
          description: payload.description,
          location: payload.location || null,
          priority: payload.priority,
          isConfidential: payload.isConfidential,
          consentAccepted: true,
          expectedResolutionHours: payload.expectedResolutionHours,
          aiSummary: payload.aiSummary || null,
          aiSuggestedCategory: payload.aiSuggestedCategory || null,
          aiSuggestedPriority: payload.aiSuggestedPriority || null,
          aiUrgencyFlag: Boolean(payload.aiUrgencyFlag),
          attachments: payload.attachments || [],
        }),
      }
    );
    return mapGrievance(res.grievance);
  }

  const grievanceId = crypto.randomUUID();
  const trackingCode = await generateNextTrackingCode();
  const dueAt = new Date(Date.now() + payload.expectedResolutionHours * 3600 * 1000);
  const reporterLabel = payload.isConfidential ? 'Confidential Reporter' : payload.studentName;

  const grievanceData = {
    id: grievanceId,
    trackingCode,
    studentId: payload.studentId,
    reporterLabel,
    category: payload.category,
    department: payload.department,
    title: payload.title.trim(),
    description: payload.description.trim(),
    location: payload.location?.trim() || null,
    status: 'SUBMITTED' as GrievanceStatus,
    priority: payload.priority,
    isConfidential: payload.isConfidential,
    isEscalated: false,
    escalatedAt: null,
    assignedStaffId: null,
    assignedStaffName: null,
    aiSummary: payload.aiSummary || null,
    aiSuggestedCategory: payload.aiSuggestedCategory || null,
    aiSuggestedPriority: payload.aiSuggestedPriority || null,
    aiUrgencyFlag: Boolean(payload.aiUrgencyFlag),
    dueAt: Timestamp.fromDate(dueAt),
    resolvedAt: null,
    reopenDeadlineAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    const grievanceRef = doc(db, 'grievances', grievanceId);
    batch.set(grievanceRef, grievanceData);

    const identityRef = doc(db, 'grievances', grievanceId, 'private_identity', 'reporter');
    batch.set(identityRef, {
      studentId: payload.studentId,
      fullName: payload.studentName,
      email: payload.studentEmail,
      universityId: payload.studentUniversityId || 'GLA-STU',
    });

    const historyId = crypto.randomUUID();
    batch.set(doc(db, 'grievances', grievanceId, 'status_history', historyId), {
      id: historyId,
      grievanceId,
      previousStatus: null,
      newStatus: 'SUBMITTED',
      changedByUid: payload.studentId,
      changedByName: reporterLabel,
      changedByRole: 'STUDENT',
      remarks: `Grievance submitted under ${payload.category}.`,
      createdAt: serverTimestamp(),
    });

    const ackMsgId = crypto.randomUUID();
    batch.set(doc(db, 'grievances', grievanceId, 'messages', ackMsgId), {
      id: ackMsgId,
      grievanceId,
      authorId: 'system',
      authorName: 'GLA Grievance Cell',
      authorRole: 'SYSTEM',
      body: `Acknowledgement: Grievance ${trackingCode} has been received and logged for review. Expected response within ${payload.expectedResolutionHours} hours.`,
      messageType: 'system_message',
      createdAt: serverTimestamp(),
    });

    for (const att of payload.attachments || []) {
      const attId = crypto.randomUUID();
      batch.set(doc(db, 'grievances', grievanceId, 'attachments', attId), {
        id: attId,
        grievanceId,
        uploadedBy: payload.studentId,
        originalFilename: att.filename,
        fileType: att.fileType,
        fileSize: att.fileSize,
        dataBase64: att.dataBase64,
        createdAt: serverTimestamp(),
      });
    }

    const notifId = crypto.randomUUID();
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      recipientId: payload.studentId,
      grievanceId,
      trackingCode,
      title: `Grievance Submitted (${trackingCode})`,
      body: `Your grievance "${payload.title.slice(0, 70)}" has been logged under ${payload.category}.`,
      type: 'SUBMITTED',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    const auditId = crypto.randomUUID();
    batch.set(doc(db, 'audit_logs', auditId), {
      id: auditId,
      actorId: payload.studentId,
      actorName: payload.isConfidential ? 'Confidential Reporter' : payload.studentName,
      action: 'GRIEVANCE_SUBMITTED',
      entityType: 'grievance',
      entityId: grievanceId,
      details: `Tracking ${trackingCode} created in ${payload.category}.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    const now = new Date();
    return {
      ...grievanceData,
      dueAt,
      createdAt: now,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `grievances/${grievanceId}`);
  }
}

export async function listGrievancesForRole(
  activeUid: string,
  role: UserRole
): Promise<Grievance[]> {
  if (getActiveDemoToken()) {
    const res = await demoApiFetch<{ grievances: Record<string, unknown>[] }>(
      '/api/demo-portal/grievances'
    );
    return res.grievances.map(mapGrievance);
  }

  try {
    const col = collection(db, 'grievances');
    const q =
      role === 'ADMIN'
        ? query(col, orderBy('createdAt', 'desc'), limit(100))
        : role === 'STAFF'
          ? query(col, where('assignedStaffId', '==', activeUid), limit(100))
          : query(col, where('studentId', '==', activeUid), limit(100));

    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => mapGrievance(d.data() as Record<string, unknown>));
    return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'grievances');
  }
}

export async function findAuthorizedGrievanceByTrackingCode(
  trackingCode: string,
  activeUid: string,
  role: UserRole
): Promise<Grievance | null> {
  const normalized = trackingCode.trim().toUpperCase();
  if (!normalized) return null;
  if (getActiveDemoToken()) {
    const res = await demoApiFetch<{ grievance: Record<string, unknown> | null }>(
      `/api/demo-portal/grievances/track/${encodeURIComponent(normalized)}`
    );
    return res.grievance ? mapGrievance(res.grievance) : null;
  }
  try {
    const col = collection(db, 'grievances');
    const q =
      role === 'ADMIN'
        ? query(col, where('trackingCode', '==', normalized), limit(1))
        : role === 'STAFF'
          ? query(
              col,
              where('trackingCode', '==', normalized),
              where('assignedStaffId', '==', activeUid),
              limit(1)
            )
          : query(
              col,
              where('trackingCode', '==', normalized),
              where('studentId', '==', activeUid),
              limit(1)
            );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return mapGrievance(snap.docs[0].data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `grievances/track/${normalized}`);
  }
}

export interface GrievanceDetailBundle {
  grievance: Grievance;
  privateIdentity: PrivateReporterIdentity | null;
  messages: GrievanceMessage[];
  history: StatusHistoryEntry[];
  attachments: GrievanceAttachment[];
  feedback: GrievanceFeedback | null;
}

export async function fetchGrievanceDetail(
  grievanceId: string,
  role: UserRole
): Promise<GrievanceDetailBundle | null> {
  if (getActiveDemoToken()) {
    try {
      const res = await demoApiFetch<{
        bundle: {
          grievance: Record<string, unknown>;
          privateIdentity: PrivateReporterIdentity | null;
          messages: Record<string, unknown>[];
          history: Record<string, unknown>[];
          attachments: Record<string, unknown>[];
          feedback: Record<string, unknown> | null;
        };
      }>(`/api/demo-portal/grievances/${encodeURIComponent(grievanceId)}`);
      const b = res.bundle;
      return {
        grievance: mapGrievance(b.grievance),
        privateIdentity: b.privateIdentity,
        messages: b.messages.map((m) => ({
          id: String(m.id),
          grievanceId: String(m.grievanceId),
          authorId: String(m.authorId),
          authorName: String(m.authorName),
          authorRole: m.authorRole as UserRole | 'SYSTEM',
          body: String(m.body),
          messageType: m.messageType as MessageType,
          createdAt: toDate(m.createdAt),
        })),
        history: b.history.map((h) => ({
          id: String(h.id),
          grievanceId: String(h.grievanceId),
          previousStatus: h.previousStatus ? (String(h.previousStatus) as GrievanceStatus) : null,
          newStatus: String(h.newStatus) as GrievanceStatus,
          changedByUid: String(h.changedByUid),
          changedByName: String(h.changedByName),
          changedByRole: h.changedByRole as UserRole | 'SYSTEM',
          remarks: String(h.remarks || ''),
          createdAt: toDate(h.createdAt),
        })),
        attachments: b.attachments.map((a) => ({
          id: String(a.id),
          grievanceId: String(a.grievanceId),
          uploadedBy: String(a.uploadedBy),
          originalFilename: String(a.originalFilename),
          fileType: a.fileType as GrievanceAttachment['fileType'],
          fileSize: Number(a.fileSize),
          dataBase64: String(a.dataBase64),
          createdAt: toDate(a.createdAt),
        })),
        feedback: b.feedback
          ? {
              grievanceId: String(b.feedback.grievanceId),
              studentId: String(b.feedback.studentId),
              rating: Number(b.feedback.rating),
              comments: String(b.feedback.comments || ''),
              createdAt: toDate(b.feedback.createdAt),
            }
          : null,
      };
    } catch {
      return null;
    }
  }

  try {
    const gSnap = await getDoc(doc(db, 'grievances', grievanceId));
    if (!gSnap.exists()) return null;
    const grievance = mapGrievance(gSnap.data() as Record<string, unknown>);

    let privateIdentity: PrivateReporterIdentity | null = null;
    if (role === 'ADMIN' || role === 'STUDENT') {
      try {
        const idSnap = await getDoc(doc(db, 'grievances', grievanceId, 'private_identity', 'reporter'));
        if (idSnap.exists()) {
          privateIdentity = idSnap.data() as PrivateReporterIdentity;
        }
      } catch {
        // Staff or unauthorized callers are blocked by rules
        privateIdentity = null;
      }
    }

    const msgQuery =
      role === 'STUDENT'
        ? query(
            collection(db, 'grievances', grievanceId, 'messages'),
            where('messageType', 'in', ['student_message', 'staff_message', 'system_message']),
            limit(100)
          )
        : query(collection(db, 'grievances', grievanceId, 'messages'), limit(100));

    const [msgSnap, histSnap, attSnap, fbSnap] = await Promise.all([
      getDocs(msgQuery),
      getDocs(query(collection(db, 'grievances', grievanceId, 'status_history'), limit(100))),
      getDocs(query(collection(db, 'grievances', grievanceId, 'attachments'), limit(20))),
      getDoc(doc(db, 'grievances', grievanceId, 'feedback', 'rating')),
    ]);

    const messages: GrievanceMessage[] = msgSnap.docs
      .map((d) => {
        const m = d.data();
        return {
          id: String(m.id),
          grievanceId: String(m.grievanceId),
          authorId: String(m.authorId),
          authorName: String(m.authorName),
          authorRole: m.authorRole as UserRole | 'SYSTEM',
          body: String(m.body),
          messageType: m.messageType as MessageType,
          createdAt: toDate(m.createdAt),
        };
      })
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    const history: StatusHistoryEntry[] = histSnap.docs
      .map((d) => {
        const h = d.data();
        return {
          id: String(h.id),
          grievanceId: String(h.grievanceId),
          previousStatus: h.previousStatus ? (String(h.previousStatus) as GrievanceStatus) : null,
          newStatus: String(h.newStatus) as GrievanceStatus,
          changedByUid: String(h.changedByUid),
          changedByName: String(h.changedByName),
          changedByRole: h.changedByRole as UserRole | 'SYSTEM',
          remarks: String(h.remarks || ''),
          createdAt: toDate(h.createdAt),
        };
      })
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    const attachments: GrievanceAttachment[] = attSnap.docs.map((d) => {
      const a = d.data();
      return {
        id: String(a.id),
        grievanceId: String(a.grievanceId),
        uploadedBy: String(a.uploadedBy),
        originalFilename: String(a.originalFilename),
        fileType: a.fileType as GrievanceAttachment['fileType'],
        fileSize: Number(a.fileSize),
        dataBase64: String(a.dataBase64),
        createdAt: toDate(a.createdAt),
      };
    });

    const feedback: GrievanceFeedback | null = fbSnap.exists()
      ? {
          grievanceId: String(fbSnap.data().grievanceId),
          studentId: String(fbSnap.data().studentId),
          rating: Number(fbSnap.data().rating),
          comments: String(fbSnap.data().comments || ''),
          createdAt: toDate(fbSnap.data().createdAt),
        }
      : null;

    return { grievance, privateIdentity, messages, history, attachments, feedback };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `grievances/${grievanceId}`);
  }
}

export async function postGrievanceMessage(params: {
  grievance: Grievance;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  body: string;
  messageType: MessageType;
}): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch(
      `/api/demo-portal/grievances/${encodeURIComponent(params.grievance.id)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          body: params.body,
          messageType: params.messageType,
        }),
      }
    );
    return;
  }

  const { grievance, authorId, authorName, authorRole, body, messageType } = params;
  const msgId = crypto.randomUUID();
  const displayAuthor =
    authorRole === 'STUDENT' && grievance.isConfidential ? 'Confidential Reporter' : authorName;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'grievances', grievance.id, 'messages', msgId), {
      id: msgId,
      grievanceId: grievance.id,
      authorId,
      authorName: displayAuthor,
      authorRole,
      body: body.trim(),
      messageType,
      createdAt: serverTimestamp(),
    });

    if (messageType !== 'internal_note') {
      const recipientId =
        authorRole === 'STUDENT' ? grievance.assignedStaffId : grievance.studentId;
      if (recipientId && recipientId !== authorId) {
        const notifId = crypto.randomUUID();
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientId,
          grievanceId: grievance.id,
          trackingCode: grievance.trackingCode,
          title: `New message on ${grievance.trackingCode}`,
          body: `${displayAuthor}: ${body.trim().slice(0, 110)}`,
          type: 'MESSAGE',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `grievances/${grievance.id}/messages`);
  }
}

export async function addAttachmentToGrievance(params: {
  grievanceId: string;
  uploadedBy: string;
  attachment: ValidatedAttachmentInput;
}): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch(
      `/api/demo-portal/grievances/${encodeURIComponent(params.grievanceId)}/attachments`,
      {
        method: 'POST',
        body: JSON.stringify(params.attachment),
      }
    );
    return;
  }

  const attId = crypto.randomUUID();
  try {
    await setDoc(doc(db, 'grievances', params.grievanceId, 'attachments', attId), {
      id: attId,
      grievanceId: params.grievanceId,
      uploadedBy: params.uploadedBy,
      originalFilename: params.attachment.filename,
      fileType: params.attachment.fileType,
      fileSize: params.attachment.fileSize,
      dataBase64: params.attachment.dataBase64,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `grievances/${params.grievanceId}/attachments`);
  }
}

export async function transitionGrievanceStatus(params: {
  grievance: Grievance;
  newStatus: GrievanceStatus;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  remarks: string;
  newPriority?: GrievancePriority;
}): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch(
      `/api/demo-portal/grievances/${encodeURIComponent(params.grievance.id)}/status`,
      {
        method: 'POST',
        body: JSON.stringify({
          newStatus: params.newStatus,
          remarks: params.remarks,
          newPriority: params.newPriority,
        }),
      }
    );
    return;
  }

  const { grievance, newStatus, actorUid, actorName, actorRole, remarks, newPriority } = params;
  const check = canTransitionStatus(
    grievance.status,
    newStatus,
    actorRole,
    grievance.reopenDeadlineAt
  );
  if (!check.allowed) {
    throw new Error(check.reason || 'Status transition is not permitted.');
  }

  const updateFields: Record<string, unknown> = {
    status: newStatus,
    updatedAt: serverTimestamp(),
  };

  if (actorRole !== 'STUDENT' && newPriority && newPriority !== grievance.priority) {
    updateFields.priority = newPriority;
  }

  if (newStatus === 'RESOLVED') {
    const reopenDeadline = new Date(Date.now() + REOPEN_WINDOW_DAYS * 24 * 3600 * 1000);
    updateFields.resolvedAt = serverTimestamp();
    updateFields.reopenDeadlineAt = Timestamp.fromDate(reopenDeadline);
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'grievances', grievance.id), updateFields);

    const histId = crypto.randomUUID();
    batch.set(doc(db, 'grievances', grievance.id, 'status_history', histId), {
      id: histId,
      grievanceId: grievance.id,
      previousStatus: grievance.status,
      newStatus,
      changedByUid: actorUid,
      changedByName:
        actorRole === 'STUDENT' && grievance.isConfidential ? 'Confidential Reporter' : actorName,
      changedByRole: actorRole,
      remarks: remarks.trim() || `Status updated to ${newStatus}.`,
      createdAt: serverTimestamp(),
    });

    const sysMsgId = crypto.randomUUID();
    batch.set(doc(db, 'grievances', grievance.id, 'messages', sysMsgId), {
      id: sysMsgId,
      grievanceId: grievance.id,
      authorId: actorUid,
      authorName: 'System Timeline',
      authorRole: 'SYSTEM',
      body: `Status changed from ${grievance.status} to ${newStatus}${remarks.trim() ? ` — "${remarks.trim()}"` : '.'}`,
      messageType: 'system_message',
      createdAt: serverTimestamp(),
    });

    const recipientId =
      actorRole === 'STUDENT' ? grievance.assignedStaffId : grievance.studentId;
    if (recipientId && recipientId !== actorUid) {
      const notifId = crypto.randomUUID();
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientId,
        grievanceId: grievance.id,
        trackingCode: grievance.trackingCode,
        title: `${grievance.trackingCode} updated to ${newStatus.replace('_', ' ')}`,
        body: remarks.trim() || `Your grievance status is now ${newStatus}.`,
        type: 'STATUS_CHANGE',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    const auditId = crypto.randomUUID();
    batch.set(doc(db, 'audit_logs', auditId), {
      id: auditId,
      actorId: actorUid,
      actorName:
        actorRole === 'STUDENT' && grievance.isConfidential ? 'Confidential Reporter' : actorName,
      action: `STATUS_${newStatus}`,
      entityType: 'grievance',
      entityId: grievance.id,
      details: `${grievance.trackingCode}: ${grievance.status} -> ${newStatus}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `grievances/${grievance.id}`);
  }
}

export async function assignStaffToGrievance(params: {
  grievance: Grievance;
  staff: StaffDirectoryEntry;
  adminUid: string;
  adminName: string;
  remarks?: string;
}): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch(
      `/api/demo-portal/grievances/${encodeURIComponent(params.grievance.id)}/assign`,
      {
        method: 'POST',
        body: JSON.stringify({
          staffUid: params.staff.uid,
          remarks: params.remarks,
        }),
      }
    );
    return;
  }

  const { grievance, staff, adminUid, adminName, remarks } = params;
  const nextStatus: GrievanceStatus =
    grievance.status === 'SUBMITTED' ||
    grievance.status === 'ACKNOWLEDGED' ||
    grievance.status === 'UNDER_REVIEW'
      ? 'ASSIGNED'
      : grievance.status;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'grievances', grievance.id), {
      assignedStaffId: staff.uid,
      assignedStaffName: staff.fullName,
      department: staff.department,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    const histId = crypto.randomUUID();
    batch.set(doc(db, 'grievances', grievance.id, 'status_history', histId), {
      id: histId,
      grievanceId: grievance.id,
      previousStatus: grievance.status,
      newStatus: nextStatus,
      changedByUid: adminUid,
      changedByName: adminName,
      changedByRole: 'ADMIN',
      remarks: remarks?.trim() || `Assigned to ${staff.fullName} (${staff.department}).`,
      createdAt: serverTimestamp(),
    });

    const notifStudentId = crypto.randomUUID();
    batch.set(doc(db, 'notifications', notifStudentId), {
      id: notifStudentId,
      recipientId: grievance.studentId,
      grievanceId: grievance.id,
      trackingCode: grievance.trackingCode,
      title: `Staff Assigned (${grievance.trackingCode})`,
      body: `Assigned to ${staff.department} coordinator for investigation.`,
      type: 'ASSIGNMENT',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    const notifStaffId = crypto.randomUUID();
    batch.set(doc(db, 'notifications', notifStaffId), {
      id: notifStaffId,
      recipientId: staff.uid,
      grievanceId: grievance.id,
      trackingCode: grievance.trackingCode,
      title: `New Case Assigned (${grievance.trackingCode})`,
      body: `${grievance.title.slice(0, 80)} · Priority: ${grievance.priority}`,
      type: 'ASSIGNMENT',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    const auditId = crypto.randomUUID();
    batch.set(doc(db, 'audit_logs', auditId), {
      id: auditId,
      actorId: adminUid,
      actorName: adminName,
      action: 'STAFF_ASSIGNED',
      entityType: 'grievance',
      entityId: grievance.id,
      details: `${grievance.trackingCode} assigned to ${staff.fullName} (${staff.uid})`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `grievances/${grievance.id}`);
  }
}

export async function escalateGrievanceCase(params: {
  grievance: Grievance;
  adminUid: string;
  adminName: string;
  reason: string;
}): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch(
      `/api/demo-portal/grievances/${encodeURIComponent(params.grievance.id)}/escalate`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: params.reason }),
      }
    );
    return;
  }

  const { grievance, adminUid, adminName, reason } = params;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'grievances', grievance.id), {
      isEscalated: true,
      escalatedAt: serverTimestamp(),
      priority: 'URGENT',
      updatedAt: serverTimestamp(),
    });

    const msgId = crypto.randomUUID();
    batch.set(doc(db, 'grievances', grievance.id, 'messages', msgId), {
      id: msgId,
      grievanceId: grievance.id,
      authorId: adminUid,
      authorName: 'Escalation Monitor',
      authorRole: 'SYSTEM',
      body: `Case flagged as Escalated by ${adminName}: ${reason}`,
      messageType: 'system_message',
      createdAt: serverTimestamp(),
    });

    if (grievance.assignedStaffId) {
      const notifStaff = crypto.randomUUID();
      batch.set(doc(db, 'notifications', notifStaff), {
        id: notifStaff,
        recipientId: grievance.assignedStaffId,
        grievanceId: grievance.id,
        trackingCode: grievance.trackingCode,
        title: `Escalated Case (${grievance.trackingCode})`,
        body: reason,
        type: 'ESCALATION',
        isRead: false,
        createdAt: serverTimestamp(),
      });
    }

    const auditId = crypto.randomUUID();
    batch.set(doc(db, 'audit_logs', auditId), {
      id: auditId,
      actorId: adminUid,
      actorName: adminName,
      action: 'CASE_ESCALATED',
      entityType: 'grievance',
      entityId: grievance.id,
      details: `${grievance.trackingCode} flagged escalated: ${reason}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `grievances/${grievance.id}`);
  }
}

export async function submitGrievanceFeedback(params: {
  grievanceId: string;
  studentId: string;
  rating: number;
  comments: string;
}): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch(
      `/api/demo-portal/grievances/${encodeURIComponent(params.grievanceId)}/feedback`,
      {
        method: 'POST',
        body: JSON.stringify({
          rating: params.rating,
          comments: params.comments,
        }),
      }
    );
    return;
  }

  try {
    await setDoc(doc(db, 'grievances', params.grievanceId, 'feedback', 'rating'), {
      grievanceId: params.grievanceId,
      studentId: params.studentId,
      rating: params.rating,
      comments: params.comments.trim(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `grievances/${params.grievanceId}/feedback/rating`
    );
  }
}

export async function listNotificationsForUser(uid: string): Promise<AppNotification[]> {
  if (getActiveDemoToken()) {
    const res = await demoApiFetch<{ notifications: Record<string, unknown>[] }>(
      '/api/demo-portal/notifications'
    );
    return res.notifications.map((n) => ({
      id: String(n.id),
      recipientId: String(n.recipientId),
      grievanceId: String(n.grievanceId),
      trackingCode: String(n.trackingCode || ''),
      title: String(n.title),
      body: String(n.body),
      type: String(n.type || 'INFO'),
      isRead: Boolean(n.isRead),
      createdAt: toDate(n.createdAt),
    }));
  }

  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const n = d.data();
        return {
          id: String(n.id),
          recipientId: String(n.recipientId),
          grievanceId: String(n.grievanceId),
          trackingCode: String(n.trackingCode || ''),
          title: String(n.title),
          body: String(n.body),
          type: String(n.type || 'INFO'),
          isRead: Boolean(n.isRead),
          createdAt: toDate(n.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch('/api/demo-portal/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ ids: [notificationId] }),
    });
    return;
  }
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notifications: AppNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.isRead).slice(0, 40);
  if (unread.length === 0) return;
  if (getActiveDemoToken()) {
    await demoApiFetch('/api/demo-portal/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ ids: unread.map((n) => n.id) }),
    });
    return;
  }
  try {
    const batch = writeBatch(db);
    for (const n of unread) {
      batch.update(doc(db, 'notifications', n.id), { isRead: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function listCategories(): Promise<GrievanceCategory[]> {
  if (getActiveDemoToken()) {
    const res = await demoApiFetch<{ categories: GrievanceCategory[] }>(
      '/api/demo-portal/categories'
    );
    return res.categories;
  }
  try {
    const snap = await getDocs(query(collection(db, 'grievance_categories'), limit(50)));
    if (snap.empty) return DEFAULT_CATEGORIES;
    return snap.docs.map((d) => d.data() as GrievanceCategory);
  } catch {
    return DEFAULT_CATEGORIES;
  }
}

export async function saveCategoryConfig(category: GrievanceCategory): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch('/api/demo-portal/categories', {
      method: 'POST',
      body: JSON.stringify(category),
    });
    return;
  }
  try {
    await setDoc(doc(db, 'grievance_categories', category.id), category);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `grievance_categories/${category.id}`);
  }
}

export async function listStaffDirectory(): Promise<StaffDirectoryEntry[]> {
  if (getActiveDemoToken()) {
    const res = await demoApiFetch<{ staff: StaffDirectoryEntry[] }>('/api/demo-portal/staff');
    return res.staff;
  }
  try {
    const snap = await getDocs(query(collection(db, 'staff_directory'), limit(50)));
    if (snap.empty) return SEEDED_STAFF_DIRECTORY;
    return snap.docs.map((d) => d.data() as StaffDirectoryEntry);
  } catch {
    return SEEDED_STAFF_DIRECTORY;
  }
}

export async function listAllUsersAdmin(): Promise<UserProfile[]> {
  if (getActiveDemoToken()) {
    const res = await demoApiFetch<{ users: Record<string, unknown>[] }>('/api/demo-portal/users');
    return res.users.map((u) => ({
      uid: String(u.uid),
      universityId: String(u.universityId || ''),
      fullName: String(u.fullName),
      email: String(u.email),
      role: u.role as UserRole,
      department: String(u.department || ''),
      preferredLanguage: (u.preferredLanguage as 'en' | 'hi') || 'en',
      createdAt: toDate(u.createdAt),
      updatedAt: toDate(u.updatedAt),
    }));
  }
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => {
      const u = d.data();
      return {
        uid: String(u.uid),
        universityId: String(u.universityId || ''),
        fullName: String(u.fullName),
        email: String(u.email),
        role: u.role as UserRole,
        department: String(u.department || ''),
        preferredLanguage: (u.preferredLanguage as 'en' | 'hi') || 'en',
        createdAt: toDate(u.createdAt),
        updatedAt: toDate(u.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminUpdateUserRole(
  targetUser: UserProfile,
  newRole: UserRole,
  adminUid: string,
  adminName: string
): Promise<void> {
  if (getActiveDemoToken()) {
    await demoApiFetch(`/api/demo-portal/users/${encodeURIComponent(targetUser.uid)}/role`, {
      method: 'POST',
      body: JSON.stringify({ role: newRole }),
    });
    return;
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      role: newRole,
      updatedAt: serverTimestamp(),
    });
    if (newRole === 'ADMIN') {
      batch.set(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        fullName: targetUser.fullName,
        email: targetUser.email,
        role: 'ADMIN',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (newRole === 'STAFF') {
      batch.set(doc(db, 'staff_directory', targetUser.uid), {
        uid: targetUser.uid,
        fullName: targetUser.fullName,
        department: targetUser.department || 'Computer Engineering & Applications',
        designation: 'Department Grievance Coordinator',
        isActive: true,
      });
    }

    const auditId = crypto.randomUUID();
    batch.set(doc(db, 'audit_logs', auditId), {
      id: auditId,
      actorId: adminUid,
      actorName: adminName,
      action: 'USER_ROLE_UPDATED',
      entityType: 'user',
      entityId: targetUser.uid,
      details: `${targetUser.email} role changed from ${targetUser.role} to ${newRole}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function listAuditLogs(): Promise<AuditLog[]> {
  if (getActiveDemoToken()) {
    const res = await demoApiFetch<{ logs: Record<string, unknown>[] }>(
      '/api/demo-portal/audit-logs'
    );
    return res.logs.map((a) => ({
      id: String(a.id),
      actorId: String(a.actorId),
      actorName: String(a.actorName),
      action: String(a.action),
      entityType: String(a.entityType),
      entityId: String(a.entityId),
      details: String(a.details || ''),
      createdAt: toDate(a.createdAt),
    }));
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => {
      const a = d.data();
      return {
        id: String(a.id),
        actorId: String(a.actorId),
        actorName: String(a.actorName),
        action: String(a.action),
        entityType: String(a.entityType),
        entityId: String(a.entityId),
        details: String(a.details || ''),
        createdAt: toDate(a.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}
