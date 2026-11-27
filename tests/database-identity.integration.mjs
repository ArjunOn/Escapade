import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { resolveAppUser } from '../src/lib/app-identity.ts';
import {
  acceptPlanningGroupInvitation, hasPlanningGroupPermission, invitePlanningGroupMember, revokePlanningGroupMember,
} from '../src/lib/planning-group.ts';

const target = new URL(process.env.DATABASE_URL);
if (target.hostname !== '127.0.0.1' || target.username !== 'escapade_test' || target.pathname !== '/escapade_m0') {
  throw new Error('Identity integration requires the disposable migration fixture');
}

const db = new PrismaClient();
try {
  const owner = await resolveAppUser(db.user, { id: '00000000-0000-4000-8000-000000000001' });
  assert.deepEqual(owner, { id: 'test-a' });
  const subject = {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'person-b@example.test',
    email_confirmed_at: '2026-01-01T00:00:00Z',
  };
  assert.equal(await resolveAppUser(db.user, subject, true), null);
  assert.equal((await db.user.findUnique({ where: { id: 'test-b' } })).authUserId, null);
  assert.equal(await resolveAppUser(db.user, { id: subject.id, email: 'new@example.test' }, true), null);

  const newAccount = { ...subject, email: 'new@example.test' };
  const [first, second] = await Promise.all([
    resolveAppUser(db.user, newAccount, true),
    resolveAppUser(db.user, newAccount, true),
  ]);
  assert.ok(first?.id);
  assert.notEqual(first.id, subject.id);
  assert.deepEqual(first, second);

  const otherOwner = { id: 'goal-a', userId: first.id };
  await assert.rejects(db.goal.update({ where: otherOwner, data: { title: 'Denied' } }), { code: 'P2025' });
  await assert.rejects(db.goal.delete({ where: otherOwner }), { code: 'P2025' });
  assert.equal((await db.goal.findUnique({ where: { id: 'goal-a', userId: owner.id } })).title, 'Synthetic goal');
  const group = await db.planningGroup.create({ data: { ownerId: owner.id, name: 'Synthetic planning group' } });
  const allowed = (actorId, permission) => hasPlanningGroupPermission(db, group.id, actorId, permission);
  assert.equal(await allowed(owner.id, 'manage_members'), true);
  assert.equal(await allowed(first.id, 'read'), false);
  assert.equal(await invitePlanningGroupMember(db, group.id, first.id, 'test-b', 'VIEWER'), null);
  assert.equal(await invitePlanningGroupMember(db, group.id, owner.id, 'test-b', 'VIEWER'), null);
  const invitation = await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER');
  assert.ok(invitation);
  assert.equal(await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER'), invitation);
  assert.equal(await allowed(first.id, 'read'), false);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, 'test-b', invitation), false);
  const accepted = await Promise.all([1, 2].map(() => acceptPlanningGroupInvitation(db, group.id, first.id, invitation)));
  assert.deepEqual(accepted.sort(), [false, true]);
  assert.equal(await allowed(first.id, 'read'), true);
  assert.equal(await allowed(first.id, 'edit'), false);
  assert.equal(await revokePlanningGroupMember(db, group.id, first.id, first.id), false);
  assert.equal(await revokePlanningGroupMember(db, group.id, owner.id, first.id), true);
  assert.equal(await allowed(first.id, 'read'), false);
  const reinvitation = await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'EDITOR');
  assert.notEqual(reinvitation, invitation);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, invitation), false);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, reinvitation), true);
  assert.equal(await allowed(first.id, 'edit'), true);
  assert.equal(await allowed(first.id, 'manage_members'), false);
  const protectedTables = await db.$queryRaw`
    SELECT relname FROM pg_class WHERE relname IN ('PlanningGroup', 'PlanningGroupMember') AND relrowsecurity
    ORDER BY relname
  `;
  assert.deepEqual(protectedTables, [{ relname: 'PlanningGroup' }, { relname: 'PlanningGroupMember' }]);
  console.log('Verified private group invitations, role separation, revocation and stale-invite denial.');
  console.log('Verified identity resolution, safe provisioning, and owner-scoped goal mutations.');
} finally {
  await db.$disconnect();
}
