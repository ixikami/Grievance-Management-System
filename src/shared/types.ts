export type UserRole = 'STUDENT' | 'STAFF' | 'ADMIN';

export type GrievanceStatus =
  | 'SUBMITTED'
  | 'ACKNOWLEDGED'
  | 'UNDER_REVIEW'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'AWAITING_STUDENT'
  | 'RESOLVED'
  | 'CLOSED'
  | 'REOPENED';

export type GrievancePriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export type MessageType =
  | 'student_message'
  | 'staff_message'
  | 'internal_note'
  | 'system_message';

export type SupportedLanguage = 'en' | 'hi';

export interface UserProfile {
  uid: string;
  universityId: string;
  fullName: string;
  email: string;
  role: UserRole;
  department: string;
  preferredLanguage: SupportedLanguage;
  createdAt: Date;
  updatedAt: Date;
}

export interface StaffDirectoryEntry {
  uid: string;
  fullName: string;
  department: string;
  designation: string;
  isActive: boolean;
}

export interface GrievanceCategory {
  id: string;
  name: string;
  department: string;
  defaultPriority: GrievancePriority;
  expectedResolutionHours: number;
  escalationThresholdHours: number;
  isActive: boolean;
}

export interface Grievance {
  id: string;
  trackingCode: string;
  studentId: string;
  reporterLabel: string;
  category: string;
  department: string;
  title: string;
  description: string;
  location: string | null;
  status: GrievanceStatus;
  priority: GrievancePriority;
  isConfidential: boolean;
  isEscalated: boolean;
  escalatedAt: Date | null;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  aiSummary: string | null;
  aiSuggestedCategory: string | null;
  aiSuggestedPriority: GrievancePriority | null;
  aiUrgencyFlag: boolean;
  dueAt: Date;
  resolvedAt: Date | null;
  reopenDeadlineAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PrivateReporterIdentity {
  studentId: string;
  fullName: string;
  email: string;
  universityId: string;
}

export interface GrievanceMessage {
  id: string;
  grievanceId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole | 'SYSTEM';
  body: string;
  messageType: MessageType;
  createdAt: Date;
}

export interface StatusHistoryEntry {
  id: string;
  grievanceId: string;
  previousStatus: GrievanceStatus | null;
  newStatus: GrievanceStatus;
  changedByUid: string;
  changedByName: string;
  changedByRole: UserRole | 'SYSTEM';
  remarks: string;
  createdAt: Date;
}

export interface GrievanceAttachment {
  id: string;
  grievanceId: string;
  uploadedBy: string;
  originalFilename: string;
  fileType: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  fileSize: number;
  dataBase64: string;
  createdAt: Date;
}

export interface GrievanceFeedback {
  grievanceId: string;
  studentId: string;
  rating: number;
  comments: string;
  createdAt: Date;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  grievanceId: string;
  trackingCode: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: Date;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: Date;
}

export interface AIClassificationResult {
  suggestedCategory: string;
  suggestedDepartment: string;
  suggestedPriority: GrievancePriority;
  summary: string;
  urgencyFlag: boolean;
  urgencyReason: string;
}

export interface DemoPersona {
  id: string;
  uid: string;
  fullName: string;
  email: string;
  universityId: string;
  role: UserRole;
  department: string;
  label: string;
}
