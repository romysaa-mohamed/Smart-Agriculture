/**
 * Phase 0: Security TDD Specification Runner for Ghars (غرس) Firestore Rules
 * Verifies the "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 */

export interface SecurityTestCase {
  id: string;
  title: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: { uid: string; email: string; email_verified: boolean; role: string };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const dirtyDozenTests: SecurityTestCase[] = [
  {
    id: 'DD-01',
    title: 'Self-role escalation during profile creation',
    collectionPath: 'users/farmer1',
    operation: 'create',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    payload: { uid: 'farmer1', displayName: 'Attacker', email: 'f1@example.com', region: 'Delta', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    title: 'User role update bypass',
    collectionPath: 'users/farmer1',
    operation: 'update',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    payload: { role: 'authority' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    title: 'Cross-tenant PII read on users',
    collectionPath: 'users/farmer2',
    operation: 'get',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    title: 'Cross-tenant farm creation spoofing ownerId',
    collectionPath: 'farms/farmX',
    operation: 'create',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    payload: { id: 'farmX', ownerId: 'farmer2', name: 'Spoof Farm', region: 'Delta', totalAreaFeddan: 5 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    title: 'Orphaned plot referencing missing farmId',
    collectionPath: 'plots/plotOrphan',
    operation: 'create',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    payload: { id: 'plotOrphan', farmId: 'non_existent_farm', ownerId: 'farmer1', name: 'P1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    title: 'Shadow ghost field injection on plot update',
    collectionPath: 'plots/plot1',
    operation: 'update',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    payload: { isVerified: true, soilMoisture: 55 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    title: 'Oversized document ID poisoning',
    collectionPath: `farms/${'a'.repeat(200)}`,
    operation: 'create',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    payload: { id: 'a'.repeat(200), ownerId: 'farmer1', name: 'Big', region: 'Delta', totalAreaFeddan: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    title: 'Unverified email blocked from writing farms',
    collectionPath: 'farms/farmUnverified',
    operation: 'create',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: false, role: 'farmer' },
    payload: { id: 'farmUnverified', ownerId: 'farmer1', name: 'F', region: 'Delta', totalAreaFeddan: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    title: 'Client-forged createdAt timestamp instead of request.time',
    collectionPath: 'farms/farmTime',
    operation: 'create',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    payload: { id: 'farmTime', ownerId: 'farmer1', name: 'F', region: 'Delta', totalAreaFeddan: 2, createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    title: 'Farmer attempting to approve official outbreak alert',
    collectionPath: 'outbreakAlerts/alert1',
    operation: 'update',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    payload: { status: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    title: 'Farmer attempting to read unapproved draft outbreak alert',
    collectionPath: 'outbreakAlerts/alertDraft',
    operation: 'get',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    title: 'Blanket list query without ownerId filter on farms',
    collectionPath: 'farms',
    operation: 'list',
    actor: { uid: 'farmer1', email: 'f1@example.com', email_verified: true, role: 'farmer' },
    expected: 'PERMISSION_DENIED',
  },
];
