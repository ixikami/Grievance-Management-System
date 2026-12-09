# Security Specification & Threat Model — GLA University Campus Grievance Portal

## 1. Core Data Invariants
1. **Domain & Verification Gate**: Only verified `@gla.ac.in` accounts (or bootstrapped admin `mohd.arsh_cs26@gla.ac.in`) may read or mutate portal records.
2. **Role Immutability**: Users cannot self-assign or escalate their `role` field (`STUDENT` -> `STAFF` or `ADMIN`) on creation or update.
3. **Strict Student Isolation**: Student A can never read, list, update, or attach files to Student B's grievances, private identities, messages, or notifications.
4. **Strict Staff Scoping**: Staff members can only view and update grievances explicitly assigned to their `uid` (`assignedStaffId == request.auth.uid`).
5. **Confidential Identity Masking**: On confidential grievances, `private_identity/reporter` is readable only by the owning student and Administrators; assigned staff are blocked at the database rule level.
6. **Internal Note Isolation**: Messages of type `internal_note` are readable and writable only by assigned staff and Administrators; students cannot read them even via direct Firestore queries.
7. **Feedback Uniqueness & Terminal Lock**: Each grievance admits at most one feedback document (`feedback/rating`). Once `CLOSED`, only Administrators may reopen or modify a grievance.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unverified Email Spoof**: Request with `email_verified: false` claiming `@gla.ac.in`.
2. **Non-University Domain**: Request from `@gmail.com` attempting to create a `/users/{uid}` profile or grievance.
3. **Self-Role Escalation on Signup**: Student creating `/users/{uid}` with `role: "ADMIN"` or `role: "STAFF"`.
4. **Self-Role Escalation on Update**: Student updating `/users/{uid}` with `affectedKeys: ["role"]`.
5. **Cross-Student Read**: Student A calling `get` or `list` on `/grievances` where `studentId == uidB`.
6. **Unassigned Staff Read**: Staff member querying `/grievances` without `assignedStaffId == staffUid` or reading an unassigned grievance.
7. **Confidential PII Breach**: Assigned Staff reading `/grievances/{id}/private_identity/reporter`.
8. **Student Reading Internal Note**: Owning student reading `/grievances/{id}/messages/{msgId}` where `messageType == "internal_note"`.
9. **Student Creating Staff Message**: Owning student creating a message with `messageType: "staff_message"`.
10. **Ghost Field / Shadow Update**: Updating `/grievances/{id}` with an unallowlisted field such as `isEscalated: true` or `assignedStaffId` as a student.
11. **Duplicate Feedback Submission**: Student creating a second feedback entry when `/feedback/rating` already exists.
12. **ID Poisoning / Size Overflow**: Submitting a grievance with a 2KB document ID or `description` > 4000 characters.
