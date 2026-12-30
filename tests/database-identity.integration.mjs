import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { resolveAppUser } from '../src/lib/app-identity.ts';
import { readAccountExport } from '../src/lib/account-export.ts';
import { invalidateProviderEventCheck } from '../src/lib/provider-event-verification.ts';
import { consumeAvailabilityQuota } from '../src/lib/ps-aia-consumer-quota.ts';
import { cancelDeletionRequest, submitDeletionRequest } from '../src/lib/account-deletion-request.ts';
import { deleteRequestedApplicationAccount } from '../src/lib/fulfill-account-deletion.ts';
import {
  createPsAiaAvailabilityGrant, listPsAiaAvailabilityAccess, readGrantedPsAiaAvailability, revokePsAiaAvailabilityGrant,
} from '../src/lib/ps-aia-availability.ts';
import {
  authorizePlannerSyncDevice, listPlannerSyncDevices, registerPlannerSyncDevice, revokePlannerSyncDevice,
  runPlannerMutation,
} from '../src/lib/planner-sync-device.ts';
import {
  cancelInventoryReservation, confirmInventoryReservation, createInventoryHold, releaseInventoryHold,
} from '../src/lib/inventory-hold.ts';
import { listGroupItinerary, removeGroupItineraryItem, shareOwnedPlannerSlot } from '../src/lib/group-itinerary.ts';
import { readGroupExpenseShare, saveGroupExpenseAllocation } from '../src/lib/group-expense.ts';
import {
  acceptPlanningGroupInvitation, createPrivatePlanningGroup, hasPlanningGroupPermission, invitePlanningGroupMember, leavePlanningGroup, listPrivatePlanningGroups, revokePlanningGroupMember,
} from '../src/lib/planning-group.ts';

const target = new URL(process.env.DATABASE_URL);
if (target.hostname !== '127.0.0.1' || target.username !== 'escapade_test' || target.pathname !== '/escapade_m0') {
  throw new Error('Identity integration requires the disposable migration fixture');
}

const db = new PrismaClient();
try {
  const quotaId = 'synthetic-quota';
  const otherQuotaId = 'synthetic-other-quota';
  const secondClient = new PrismaClient();
  const quotaMinute = new Date('2031-02-01T10:00:00.000Z');
  try {
    await db.$executeRaw`
      INSERT INTO "PsAiaConsumerQuota" ("consumerId", "minute", "requests")
      VALUES (${quotaId}, ${quotaMinute}, 27)
    `;
    const checks = await Promise.all(Array.from({ length: 8 }, (_, index) =>
      consumeAvailabilityQuota(index % 2 ? db : secondClient, quotaId, quotaMinute)));
    assert.equal(checks.filter(Boolean).length, 3);
    assert.equal(await consumeAvailabilityQuota(secondClient, otherQuotaId), true);
    assert.equal(await consumeAvailabilityQuota(db, quotaId, new Date(+quotaMinute + 60_000)), true);
    assert.equal((await db.psAiaConsumerQuota.findUniqueOrThrow({ where: { consumerId: quotaId } })).requests, 1);
    // A day runs from midnight Pacific, which is 08:00 UTC in winter.
    await db.$executeRaw`UPDATE "PsAiaConsumerQuota" SET "minute" = '2031-02-01T08:00:00Z', "requests" = 29 WHERE "consumerId" = ${quotaId}`;
    const daily = hour => consumeAvailabilityQuota(db, quotaId, new Date(`2031-02-${hour}:59:00Z`), 'day');
    assert.deepEqual([await daily('01T23'), await daily('02T07'), await daily('02T08')], [true, false, true]);
  } finally {
    await db.psAiaConsumerQuota.deleteMany({ where: { consumerId: { in: [quotaId, otherQuotaId] } } });
    await secondClient.$disconnect();
  }
  const sourceId = 'synthetic-verification-invalidation';
  const sourceCheckedAt = new Date('2031-01-01T10:00:00.000Z');
  await db.externalEvent.createMany({ data: ['eventbrite', 'ticketmaster'].map(sourceName => ({
    sourceId, sourceName, sourceCheckedAt, startDateTime: sourceCheckedAt,
    title: 'Synthetic refresh fixture', url: 'https://example.test/event', tags: [],
  })) });
  try {
    await invalidateProviderEventCheck(db, 'eventbrite', undefined);
    assert.equal(await db.externalEvent.count({ where: { sourceId, sourceCheckedAt } }), 2);
    await invalidateProviderEventCheck(db, 'eventbrite', sourceId);
    await invalidateProviderEventCheck(db, 'eventbrite', sourceId);
    const events = await db.externalEvent.findMany({ where: { sourceId }, orderBy: { sourceName: 'asc' },
      select: { sourceName: true, sourceCheckedAt: true, startDateTime: true } });
    assert.deepEqual(events, [
      { sourceName: 'eventbrite', sourceCheckedAt: null, startDateTime: sourceCheckedAt },
      { sourceName: 'ticketmaster', sourceCheckedAt, startDateTime: sourceCheckedAt },
    ]);
  } finally {
    await db.externalEvent.deleteMany({ where: { sourceId } });
  }
  const ownerSubject = '00000000-0000-4000-8000-000000000001';
  const owner = await resolveAppUser(db.user, { id: ownerSubject });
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
  const setGroupEligibility = (id, allowed) => db.$executeRaw`
    UPDATE "User" SET "privatePlanningGroupAllowed" = ${allowed}, "adultEligibilityVerified" = true WHERE id = ${id}
  `;
  const operationId = 'fixture-private-group';
  const groupName = 'Synthetic planning group';
  assert.equal(await createPrivatePlanningGroup(db, owner.id, operationId, groupName), null);
  await setGroupEligibility(owner.id, true);
  await setGroupEligibility('test-b', true);
  assert.equal(await createPrivatePlanningGroup(db, 'test-b', operationId, groupName), null);
  await setGroupEligibility('test-b', false);
  assert.equal(await createPrivatePlanningGroup(db, owner.id, operationId, ' '), null);
  const [group, replayedGroup] = await Promise.all([
    createPrivatePlanningGroup(db, owner.id, operationId, groupName),
    createPrivatePlanningGroup(db, owner.id, operationId, ' ' + groupName),
  ]);
  assert.ok(group);
  assert.deepEqual(replayedGroup, group);
  assert.equal(await db.planningGroup.count({ where: { ownerId: owner.id } }), 1);
  assert.equal(await createPrivatePlanningGroup(db, owner.id, operationId, 'Different group'), null);
  const allowed = (actorId, permission) => hasPlanningGroupPermission(db, group.id, actorId, permission);
  assert.equal(await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER'), null);
  await setGroupEligibility(first.id, true);
  assert.equal(await allowed(owner.id, 'manage_members'), true);
  assert.equal(await allowed(first.id, 'read'), false);
  assert.equal(await invitePlanningGroupMember(db, group.id, first.id, 'test-b', 'VIEWER'), null);
  assert.equal(await invitePlanningGroupMember(db, group.id, owner.id, 'test-b', 'VIEWER'), null);
  const invitation = await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER');
  assert.ok(invitation);
  assert.equal(await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER'), invitation);
  assert.equal(await allowed(first.id, 'read'), false);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, 'test-b', invitation), false);
  await setGroupEligibility(first.id, false);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, invitation), false);
  await setGroupEligibility(first.id, true);
  const accepted = await Promise.all([1, 2].map(() => acceptPlanningGroupInvitation(db, group.id, first.id, invitation)));
  assert.deepEqual(accepted.sort(), [false, true]);
  assert.equal(await allowed(first.id, 'read'), true);
  assert.equal(await allowed(first.id, 'edit'), false);
  const startsAt = new Date('2031-02-01T10:00:00.000Z');
  const endsAt = new Date('2031-02-01T11:00:00.000Z');
  const schedule = { startsAt, endsAt, timeZone: 'UTC' };
  const ownerSlot = await db.plannerSlot.create({
    data: { ...schedule, userId: owner.id, title: 'Owner event', operationId: 'shared-owner-fixture' },
  });
  const editorSlot = await db.plannerSlot.create({
    data: { ...schedule, userId: first.id, title: 'Editor event', operationId: 'shared-editor-fixture',
      completedAt: endsAt, reflection: 'Private fixture reflection' },
  });
  const published = await shareOwnedPlannerSlot(db, group.id, owner.id, ownerSlot.id);
  const grantRange = { from: new Date(+startsAt + 60_000), to: endsAt };
  const consentedAt = new Date(+startsAt - 3600_000);
  const consumerId = 'synthetic-ps-aia';
  const grant = await createPsAiaAvailabilityGrant(db, owner.id, consumerId, grantRange, startsAt, consentedAt);
  const identity = { applicationUserId: owner.id, consumerId };
  assert.equal(await createPsAiaAvailabilityGrant(db, 'test-b', consumerId, grantRange, startsAt, consentedAt), null);
  assert.deepEqual(await readGrantedPsAiaAvailability(db, identity, grant.id, grantRange, consentedAt), {
    version: 1, busy: [{ startsAt: grantRange.from.toISOString(), endsAt: endsAt.toISOString() }],
  });
  assert.equal(await readGrantedPsAiaAvailability(db, { ...identity, consumerId: 'foreign' }, grant.id, grantRange, consentedAt), null);
  assert.equal(await readGrantedPsAiaAvailability(db, identity, grant.id, grantRange, startsAt), null);
  assert.equal(await revokePsAiaAvailabilityGrant(db, first.id, grant.id, consentedAt), false);
  assert.equal(await revokePsAiaAvailabilityGrant(db, owner.id, grant.id, consentedAt), true);
  assert.equal(await readGrantedPsAiaAvailability(db, identity, grant.id, grantRange, consentedAt), null);
  assert.equal(await listPsAiaAvailabilityAccess(db, first.id, grant.id), null);
  assert.deepEqual(await listPsAiaAvailabilityAccess(db, owner.id, grant.id), {
    consumerId, accessedAt: [consentedAt.toISOString()],
  });
  const consentArchive = await readAccountExport(db, owner.id);
  assert.equal(consentArchive.archive.privacy.grants[0].consumerId, consumerId);
  assert.deepEqual(consentArchive.archive.privacy.grantAccesses, [{ grantId: grant.id, accessedAt: consentedAt }]);
  assert.deepEqual((await readAccountExport(db, first.id)).archive.privacy.grants, []);
  const retentionCutoff = new Date('2025-01-01T00:00:00.000Z');
  await db.psAiaAvailabilityAccess.createMany({ data: [
    { grantId: grant.id, accessedAt: new Date(+retentionCutoff - 1) },
    { grantId: grant.id, accessedAt: retentionCutoff },
  ] });
  const clean = (extra = [], databaseUrl = target.href) => spawnSync(process.execPath,
    ['scripts/cleanup-availability-access.mjs', '--before', retentionCutoff.toISOString(), ...extra],
    { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: 'utf8', timeout: 15000 });
  const remote = new URL(target);
  remote.hostname = 'example.test';
  assert.notEqual(clean(['--apply'], remote.href).status, 0);
  const preview = clean();
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /Found 1 availability access records/);
  assert.equal(await db.psAiaAvailabilityAccess.count({ where: { grantId: grant.id } }), 3);
  const applied = clean(['--apply']);
  assert.equal(applied.status, 0, applied.stderr);
  assert.match(applied.stdout, /Deleted 1 availability access records/);
  assert.equal(await db.psAiaAvailabilityAccess.count({ where: { grantId: grant.id } }), 2);
  assert.ok((await db.psAiaAvailabilityGrant.findUniqueOrThrow({ where: { id: grant.id } })).revokedAt);
  await db.psAiaAvailabilityGrant.delete({ where: { id: grant.id } });
  assert.equal(await db.psAiaAvailabilityAccess.count({ where: { grantId: grant.id } }), 0);
  const reportIds = ['fixture-report-reviewed', 'fixture-report-boundary', 'fixture-report-pending'];
  await db.planningGroupReport.createMany({ data: [
    { id: reportIds[0], groupId: group.id, userId: owner.id, category: 'PRIVACY', reviewedAt: new Date(+retentionCutoff - 1),
      reviewedBySubject: subject.id },
    { id: reportIds[1], groupId: group.id, userId: owner.id, category: 'SPAM', reviewedAt: retentionCutoff,
      reviewedBySubject: subject.id },
    { id: reportIds[2], groupId: group.id, userId: owner.id, category: 'OTHER' },
  ].map(row => ({ ...row, createdAt: new Date(+retentionCutoff - 86_400_000) })) });
  const cleanReports = (extra = [], databaseUrl = target.href, cutoff = retentionCutoff.toISOString()) =>
    spawnSync(process.execPath, ['scripts/cleanup-group-reports.mjs', '--before', cutoff, ...extra],
      { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: 'utf8', timeout: 15000 });
  assert.notEqual(cleanReports(['--apply'], remote.href).status, 0);
  assert.notEqual(cleanReports(['--apply'], target.href, '2099-01-01T00:00:00.000Z').status, 0);
  const reportPreview = cleanReports();
  assert.equal(reportPreview.status, 0, reportPreview.stderr);
  assert.match(reportPreview.stdout, /Found 1 reviewed group reports/);
  assert.equal(await db.planningGroupReport.count({ where: { id: { in: reportIds } } }), 3);
  const reportCleanup = cleanReports(['--apply']);
  assert.equal(reportCleanup.status, 0, reportCleanup.stderr);
  assert.match(reportCleanup.stdout, /Deleted 1 reviewed group reports/);
  assert.deepEqual((await db.planningGroupReport.findMany({ where: { id: { in: reportIds } },
    orderBy: { id: 'asc' }, select: { id: true } })).map(row => row.id), reportIds.slice(1));
  const reportRetry = cleanReports(['--apply']);
  assert.equal(reportRetry.status, 0, reportRetry.stderr);
  assert.match(reportRetry.stdout, /Deleted 0 reviewed group reports/);
  await db.planningGroupReport.deleteMany({ where: { id: { in: reportIds } } });
  console.log('Verified group report dry run, strict reviewed cutoff, pending retention and replay.');
  assert.deepEqual(await shareOwnedPlannerSlot(db, group.id, owner.id, ownerSlot.id), published);
  assert.deepEqual(Object.keys(published).sort(), ['endsAt', 'id', 'startsAt', 'timeZone', 'title']);
  assert.deepEqual(await listGroupItinerary(db, group.id, first.id, startsAt, endsAt), [{ ...published, canRetract: false }]);
  assert.equal(await listGroupItinerary(db, group.id, 'test-b', startsAt, endsAt), null);
  assert.equal(await shareOwnedPlannerSlot(db, group.id, first.id, editorSlot.id), null);
  assert.equal(await revokePlanningGroupMember(db, group.id, first.id, first.id), false);
  assert.equal(await revokePlanningGroupMember(db, group.id, owner.id, first.id), true);
  assert.equal(await allowed(first.id, 'read'), false);
  const reinvitation = await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'EDITOR');
  assert.notEqual(reinvitation, invitation);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, invitation), false);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, reinvitation), true);
  assert.equal(await allowed(first.id, 'edit'), true);
  assert.equal(await allowed(first.id, 'manage_members'), false);
  assert.equal(await shareOwnedPlannerSlot(db, group.id, first.id, ownerSlot.id), null);
  const editorItem = await shareOwnedPlannerSlot(db, group.id, first.id, editorSlot.id);
  assert.ok(editorItem);
  assert.equal('reflection' in editorItem, false);
  const editorItems = await listGroupItinerary(db, group.id, first.id, startsAt, endsAt);
  assert.equal(editorItems.find(item => item.id === published.id).canRetract, false);
  assert.equal(editorItems.find(item => item.id === editorItem.id).canRetract, true);
  assert.ok(editorItems.every(item => !('sourceSlot' in item)));
  const editorArchive = (await readAccountExport(db, first.id)).archive.groups;
  assert.deepEqual(editorArchive.publications.map(item => item.sourceSlotId), [editorSlot.id]);
  assert.deepEqual(editorArchive.ownedGroups, []);
  assert.equal(editorArchive.memberships[0].state, 'ACTIVE');
  assert.ok(!('invitationId' in editorArchive.memberships[0]));
  await setGroupEligibility(first.id, false);
  assert.equal(await listGroupItinerary(db, group.id, first.id, startsAt, endsAt), null);
  assert.deepEqual((await readAccountExport(db, first.id)).archive.groups.publications, []);
  assert.deepEqual(await listGroupItinerary(db, group.id, owner.id, startsAt, endsAt), [{ ...published, canRetract: true }]);
  assert.equal(await removeGroupItineraryItem(db, group.id, first.id, published.id), false);
  assert.equal(await removeGroupItineraryItem(db, group.id, first.id, editorItem.id), true);
  await setGroupEligibility(first.id, true);
  assert.equal(await removeGroupItineraryItem(db, group.id, first.id, published.id), false);
  assert.deepEqual(await listGroupItinerary(db, group.id, owner.id, startsAt, endsAt), [{ ...published, canRetract: true }]);
  const republished = await shareOwnedPlannerSlot(db, group.id, first.id, editorSlot.id);
  assert.ok(republished && republished.id !== editorItem.id);
  assert.equal(await removeGroupItineraryItem(db, group.id, owner.id, republished.id), true);
  await shareOwnedPlannerSlot(db, group.id, first.id, editorSlot.id);
  await db.plannerSlot.update({ where: { id: ownerSlot.id }, data: { cancelledAt: new Date() } });
  assert.equal((await listGroupItinerary(db, group.id, owner.id, startsAt, endsAt)).length, 1);
  assert.equal(await leavePlanningGroup(db, group.id, first.id), true);
  assert.deepEqual(await listGroupItinerary(db, group.id, owner.id, startsAt, endsAt), []);
  assert.equal(await listGroupItinerary(db, group.id, first.id, startsAt, endsAt), null);
  const inviteTime = new Date('2031-02-01T12:00:00.000Z');
  const expiry = new Date('2031-02-08T12:00:00.000Z');
  const expiring = await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER', inviteTime);
  assert.ok(expiring);
  assert.equal(await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER', new Date(+expiry - 1)), expiring);
  const listFor = (actorId, asOf) => listPrivatePlanningGroups(db, actorId, undefined, asOf);
  assert.deepEqual(await listFor(owner.id, inviteTime), { groups: [
    { id: group.id, name: group.name, role: 'OWNER' },
  ], nextCursor: null });
  assert.deepEqual(await listFor(first.id, inviteTime), { groups: [
    { id: group.id, name: group.name, role: 'VIEWER', invitation: { id: expiring, expiresAt: expiry } },
  ], nextCursor: null });
  assert.deepEqual((await listFor('test-b', inviteTime)).groups, []);
  assert.deepEqual((await listFor(first.id, expiry)).groups, []);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, expiring, expiry), false);
  assert.equal(await allowed(first.id, 'read'), false);
  const renewed = await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER', expiry);
  assert.ok(renewed && renewed !== expiring);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, expiring, expiry), false);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, renewed, expiry), true);
  assert.deepEqual((await listFor(first.id, expiry)).groups, [{ id: group.id, name: group.name, role: 'VIEWER' }]);
  await setGroupEligibility(owner.id, false);
  assert.deepEqual((await listFor(first.id, expiry)).groups, []);
  await setGroupEligibility(owner.id, true);
  assert.equal(await allowed(first.id, 'read'), true);
  assert.equal((await db.planningGroupMember.findUniqueOrThrow({
    where: { groupId_userId: { groupId: group.id, userId: first.id } },
  })).invitationExpiresAt, null);
  const participants = [owner.id, first.id];
  assert.deepEqual(await saveGroupExpenseAllocation(db, group.id, first.id, 'expense-a', participants, 'fixture-split'), { outcome: 'denied' });
  assert.deepEqual(await saveGroupExpenseAllocation(db, group.id, owner.id, 'expense-a', [owner.id, 'test-b'], 'fixture-split'),
    { outcome: 'invalid_participants' });
  const publishedExpense = await saveGroupExpenseAllocation(db, group.id, owner.id, 'expense-a', participants, 'fixture-split');
  assert.equal(publishedExpense.created, true);
  assert.deepEqual(await saveGroupExpenseAllocation(db, group.id, owner.id, 'expense-a', [...participants].reverse(), 'fixture-split'),
    { outcome: 'saved', id: publishedExpense.id, created: false });
  const ownerShare = await readGroupExpenseShare(db, group.id, owner.id, publishedExpense.id);
  const viewerShare = await readGroupExpenseShare(db, group.id, first.id, publishedExpense.id);
  assert.deepEqual(Object.keys(viewerShare).sort(), ['amountMinor', 'currency', 'id']);
  assert.equal(ownerShare.currency, 'USD');
  assert.equal(BigInt(ownerShare.amountMinor) + BigInt(viewerShare.amountMinor), 9007199254740997n);
  assert.deepEqual((await readAccountExport(db, first.id)).archive.groups.expenseShares,
    [{ allocationId: publishedExpense.id, groupId: group.id, amountMinor: viewerShare.amountMinor, currency: 'USD' }]);
  assert.equal(await readGroupExpenseShare(db, group.id, 'test-b', publishedExpense.id), null);
  await setGroupEligibility(first.id, false);
  assert.equal(await readGroupExpenseShare(db, group.id, owner.id, publishedExpense.id), null);
  assert.deepEqual((await readAccountExport(db, owner.id)).archive.groups.expenseShares, []);
  assert.deepEqual(await saveGroupExpenseAllocation(db, group.id, owner.id, 'expense-a', participants, 'fixture-split'),
    { outcome: 'invalid_participants' });
  assert.equal(await leavePlanningGroup(db, group.id, owner.id), false);
  assert.equal(await leavePlanningGroup(db, group.id, "test-b"), false);
  assert.equal(await leavePlanningGroup(db, group.id, first.id), true);
  assert.equal(await db.groupExpenseAllocation.count({ where: { id: publishedExpense.id } }), 0);
  await setGroupEligibility(first.id, true);
  assert.equal(await allowed(first.id, 'read'), false);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, renewed, expiry), false);
  assert.equal(await readGroupExpenseShare(db, group.id, owner.id, publishedExpense.id), null);
  assert.equal(await readGroupExpenseShare(db, group.id, first.id, publishedExpense.id), null);
  assert.equal((await db.budgetExpense.findUniqueOrThrow({ where: { id: 'expense-a' } })).amountMinor, 9007199254740997n);
  const newInvitation = await invitePlanningGroupMember(db, group.id, owner.id, first.id, 'VIEWER');
  assert.ok(newInvitation && newInvitation !== renewed);
  assert.equal(await acceptPlanningGroupInvitation(db, group.id, first.id, newInvitation), true);
  assert.deepEqual(await saveGroupExpenseAllocation(db, group.id, owner.id, 'expense-a', participants, 'fixture-split'),
    { outcome: 'conflict' });
  assert.equal(await db.groupExpenseAllocation.count({ where: { groupId: group.id } }), 0);
  const newAllocation = await saveGroupExpenseAllocation(db, group.id, owner.id, 'expense-a', participants, 'fixture-split-new');
  assert.equal(newAllocation.created, true);
  assert.notEqual(newAllocation.id, publishedExpense.id);
  assert.equal(await readGroupExpenseShare(db, group.id, first.id, publishedExpense.id), null);
  console.log('Verified exact group expense allocations, participant-only reads and revocation.');
  const protectedTables = await db.$queryRaw`
    SELECT relname FROM pg_class
    WHERE relname IN ('GroupExpenseOperation', 'GroupItineraryItem', 'PlanningGroup', 'PlanningGroupMember') AND relrowsecurity
    ORDER BY relname
  `;
  assert.deepEqual(protectedTables, [{ relname: 'GroupExpenseOperation' }, { relname: 'GroupItineraryItem' }, { relname: 'PlanningGroup' }, { relname: 'PlanningGroupMember' }]);
  await db.planningGroup.delete({ where: { id: group.id } });
  await db.plannerSlot.deleteMany({ where: { id: { in: [ownerSlot.id, editorSlot.id] } } });
  const inventory = await db.marketplaceInventory.create({ data: { capacity: 1, currency: 'JPY', unitPriceMinor: 9007199254740993n } });
  const now = new Date('2031-03-01T12:00:00.000Z');
  const operation = { operationId: crypto.randomUUID(), quantity: 1 };
  assert.deepEqual(await createInventoryHold(db, inventory.id, owner.id, operation, now), { outcome: 'unavailable' });
  await db.marketplaceInventory.update({ where: { id: inventory.id }, data: { active: true } });
  assert.deepEqual(await createInventoryHold(db, inventory.id, owner.id, operation, now), { outcome: 'unavailable' });
  assert.deepEqual(await createInventoryHold(db, inventory.id, 'test-b', operation, now), { outcome: 'unavailable' });
  await db.$executeRaw`UPDATE "User" SET "marketplaceReservationAllowed" = true, "adultEligibilityVerified" = true WHERE id IN (${owner.id}, ${first.id})`;
  const competitors = [owner.id, first.id];
  const outcomes = await Promise.all(competitors.map(actor => createInventoryHold(db, inventory.id, actor, operation, now)));
  assert.deepEqual(outcomes.map(result => result.outcome).sort(), ['capacity', 'held']);
  const winner = outcomes.findIndex(result => result.outcome === 'held');
  const held = outcomes[winner].hold;
  const winnerId = competitors[winner];
  const otherId = competitors[1 - winner];
  assert.deepEqual(await createInventoryHold(db, inventory.id, winnerId, operation, now),
    { outcome: 'held', created: false, hold: held });
  assert.deepEqual(await createInventoryHold(db, inventory.id, winnerId, { ...operation, quantity: 2 }, now),
    { outcome: 'conflict' });
  assert.equal(await releaseInventoryHold(db, inventory.id, otherId, held.id, now), false);
  const acceptedQuote = { currency: 'JPY', totalMinor: '9007199254740993' };
  assert.equal(held.quoteTotalMinor, acceptedQuote.totalMinor);
  assert.deepEqual(await confirmInventoryReservation(db, inventory.id, winnerId, held.id, acceptedQuote, held.expiresAt),
    { outcome: 'closed' });
  assert.deepEqual(await createInventoryHold(db, inventory.id, winnerId, operation, held.expiresAt), { outcome: 'closed' });
  const replacement = await createInventoryHold(db, inventory.id, otherId, operation, held.expiresAt);
  assert.equal(replacement.outcome, 'held');
  assert.notEqual(replacement.hold.id, held.id);
  assert.equal(await releaseInventoryHold(db, inventory.id, otherId, replacement.hold.id, held.expiresAt), true);
  assert.equal(await releaseInventoryHold(db, inventory.id, otherId, replacement.hold.id, held.expiresAt), true);
  const finalHold = await createInventoryHold(db, inventory.id, winnerId, {
    ...operation, operationId: crypto.randomUUID(),
  }, held.expiresAt);
  assert.equal(finalHold.outcome, 'held');
  await db.$executeRaw`UPDATE "User" SET "marketplaceReservationAllowed" = false WHERE id = ${winnerId}`;
  assert.deepEqual(await confirmInventoryReservation(db, inventory.id, winnerId, finalHold.hold.id, acceptedQuote, held.expiresAt),
    { outcome: 'unavailable' });
  assert.deepEqual(await createInventoryHold(db, inventory.id, winnerId, operation, now), { outcome: 'unavailable' });
  await db.$executeRaw`UPDATE "User" SET "marketplaceReservationAllowed" = true WHERE id = ${winnerId}`;
  await db.marketplaceInventory.update({
    where: { id: inventory.id }, data: { unitPriceMinor: 500n },
  });
  assert.deepEqual(await confirmInventoryReservation(db, inventory.id, otherId, finalHold.hold.id, acceptedQuote, held.expiresAt),
    { outcome: 'unavailable' });
  assert.deepEqual(await confirmInventoryReservation(db, inventory.id, winnerId, finalHold.hold.id,
    { ...acceptedQuote, totalMinor: '500' }, held.expiresAt), { outcome: 'quote_mismatch' });
  assert.deepEqual(await confirmInventoryReservation(db, inventory.id, winnerId, finalHold.hold.id,
    { ...acceptedQuote, currency: 'USD' }, held.expiresAt), { outcome: 'quote_mismatch' });
  const confirmations = await Promise.all([1, 2].map(() =>
    confirmInventoryReservation(db, inventory.id, winnerId, finalHold.hold.id, acceptedQuote, held.expiresAt)));
  assert.deepEqual(confirmations.map(result => result.created).sort(), [false, true]);
  assert.equal(confirmations[0].reservation.id, confirmations[1].reservation.id);
  assert.equal(confirmations[0].reservation.quoteTotalMinor, acceptedQuote.totalMinor);
  assert.equal(await releaseInventoryHold(db, inventory.id, winnerId, finalHold.hold.id, held.expiresAt), false);
  const another = { operationId: crypto.randomUUID(), quantity: 1 };
  const afterExpiry = finalHold.hold.expiresAt;
  assert.deepEqual(await createInventoryHold(db, inventory.id, otherId, another, afterExpiry), { outcome: 'capacity' });
  assert.equal(await cancelInventoryReservation(db, inventory.id, otherId, finalHold.hold.id, afterExpiry), false);
  await db.$executeRaw`UPDATE "User" SET "marketplaceReservationAllowed" = false WHERE id = ${winnerId}`;
  assert.equal(await cancelInventoryReservation(db, inventory.id, winnerId, finalHold.hold.id, afterExpiry), true);
  assert.equal(await cancelInventoryReservation(db, inventory.id, winnerId, finalHold.hold.id, afterExpiry), true);
  await db.$executeRaw`UPDATE "User" SET "marketplaceReservationAllowed" = true WHERE id = ${winnerId}`;
  assert.deepEqual(await confirmInventoryReservation(db, inventory.id, winnerId, finalHold.hold.id, acceptedQuote, afterExpiry),
    { outcome: 'closed' });
  assert.equal((await createInventoryHold(db, inventory.id, otherId, another, afterExpiry)).hold.quoteTotalMinor, '500');
  await db.marketplaceInventory.delete({ where: { id: inventory.id } });
  const multiple = await db.marketplaceInventory.create({
    data: { capacity: 2, active: true, currency: 'JPY', unitPriceMinor: 9007199254740993n },
  });
  assert.equal((await createInventoryHold(db, multiple.id, owner.id, { ...operation, quantity: 2 }, now)).hold.quoteTotalMinor,
    '18014398509481986');
  await db.marketplaceInventory.delete({ where: { id: multiple.id } });
  assert.equal(await registerPlannerSyncDevice(db, 'test-b', 'Unverified device', now), null);
  const registered = await registerPlannerSyncDevice(db, owner.id, '  Local fixture device  ', now);
  assert.equal(registered.device.label, 'Local fixture device');
  assert.equal('tokenHash' in registered.device, false);
  const stored = await db.plannerSyncDevice.findUniqueOrThrow({ where: { id: registered.device.id } });
  assert.match(stored.tokenHash, /^[a-f0-9]{64}$/);
  assert.notEqual(stored.tokenHash, registered.secret);
  assert.deepEqual(await listPlannerSyncDevices(db, owner.id, now), [registered.device]);
  assert.deepEqual(await listPlannerSyncDevices(db, first.id, now), []);
  assert.equal(await authorizePlannerSyncDevice(db, owner.id, registered.device.id, registered.secret, now), true);
  assert.equal(await authorizePlannerSyncDevice(db, first.id, registered.device.id, registered.secret, now), false);
  assert.equal(await authorizePlannerSyncDevice(db, owner.id, registered.device.id, 'A'.repeat(43), now), false);
  assert.equal(await authorizePlannerSyncDevice(db, owner.id, registered.device.id, registered.secret, registered.device.expiresAt), false);
  assert.equal(await revokePlannerSyncDevice(db, first.id, registered.device.id, now), false);
  assert.equal(await revokePlannerSyncDevice(db, owner.id, registered.device.id, now), true);
  assert.equal(await authorizePlannerSyncDevice(db, owner.id, registered.device.id, registered.secret, now), false);
  assert.deepEqual(await listPlannerSyncDevices(db, owner.id, now), []);
  const atomic = await registerPlannerSyncDevice(db, owner.id, 'Replay lock fixture');
  const credential = { id: atomic.device.id, secret: atomic.secret };
  const entered = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const replay = runPlannerMutation(db, owner.id, credential, async tx => {
    entered.resolve();
    await finish.promise;
    return (await tx.user.findUniqueOrThrow({ where: { id: owner.id }, select: { id: true } })).id;
  });
  await Promise.race([entered.promise, replay.then(() => { throw new Error('Replay did not enter the transaction'); })]);
  try {
    await assert.rejects(db.$queryRaw`
      SELECT id FROM "PlannerSyncDevice" WHERE id = ${atomic.device.id} FOR UPDATE NOWAIT
    `, error => error.meta?.code === '55P03');
  } finally {
    finish.resolve();
  }
  assert.deepEqual(await replay, { authorized: true, value: owner.id });
  assert.equal(await revokePlannerSyncDevice(db, owner.id, atomic.device.id), true);
  assert.deepEqual(await runPlannerMutation(db, owner.id, credential, async () => {
    throw new Error('Revoked device reached the mutation');
  }), { authorized: false });
  console.log('Verified sync device account binding, credential hashing, expiry and revocation.');
  console.log('Verified inventory capacity under concurrent requests, replay, expiry and owner-only release.');
  console.log('Verified private itinerary field minimization, owner-scoped publication, cancellation and revocation.');
  const extraGroups = Array.from({ length: 51 }, (_, index) => ({
    id: 'fixture-page-' + String(index).padStart(2, '0'),
    ownerId: owner.id, name: 'Synthetic paginated group',
  }));
  await db.planningGroup.createMany({ data: extraGroups });
  const pageOne = await listPrivatePlanningGroups(db, owner.id);
  assert.equal(pageOne.groups.length, 50);
  assert.equal(pageOne.nextCursor, pageOne.groups.at(-1).id);
  const pageTwo = await listPrivatePlanningGroups(db, owner.id, pageOne.nextCursor);
  assert.equal(pageTwo.groups.length, 1);
  assert.equal(pageTwo.nextCursor, null);
  const pages = [...pageOne.groups, ...pageTwo.groups];
  assert.deepEqual(pages.map(row => row.id), extraGroups.map(row => row.id));
  assert.ok(pages.every(row => row.role === 'OWNER' && !('invitation' in row)));
  assert.deepEqual(await listPrivatePlanningGroups(db, first.id, pageOne.nextCursor), { groups: [], nextCursor: null });
  console.log('Verified private group invitations, role separation, revocation and stale-invite denial.');
  console.log('Verified identity resolution, safe provisioning, and owner-scoped goal mutations.');
  {
    const subject = crypto.randomUUID();
    const departing = await db.user.create({
      data: { authUserId: subject, email: 'deletion@example.test', name: 'Synthetic deletion account' },
    });
    const id = departing.id;
    const requestId = crypto.randomUUID();
    const cancelled = crypto.randomUUID();
    await submitDeletionRequest(db, id, cancelled);
    await cancelDeletionRequest(db, id, cancelled);
    assert.equal(await deleteRequestedApplicationAccount(db, id, subject, cancelled), false);
    await submitDeletionRequest(db, id, requestId);
    assert.equal(await deleteRequestedApplicationAccount(db, id, ownerSubject, requestId), false);
    assert.equal(await deleteRequestedApplicationAccount(db, owner.id, ownerSubject, requestId), false);
    const weekend = await db.weekend.create({ data: { userId: id, startDate: startsAt, endDate: endsAt } });
    const activity = await db.activity.create({ data: { userId: id, title: 'Legacy fixture', category: 'Art' } });
    const legacy = await db.plannedActivity.create({
      data: { weekendId: weekend.id, activityId: activity.id, date: startsAt, startTime: '10:00', durationMin: 60, cost: 0 },
    });
    const slot = await db.plannerSlot.create({ data: { ...schedule, title: 'Private slot', userId: id, operationId: 'deletion-fixture' } });
    const ownPeriod = await db.budgetPeriod.create({
      data: { userId: id, currency: 'USD', limitMinor: 1000n, startsAt, endsAt },
    });
    const ownCommitment = await db.budgetCommitment.create({
      data: { periodId: ownPeriod.id, plannerSlotId: slot.id, amountMinor: 500n },
    });
    const ownExpense = await db.budgetExpense.create({
      data: { periodId: ownPeriod.id, commitmentId: ownCommitment.id, amountMinor: 500n, occurredAt: startsAt },
    });
    await registerPlannerSyncDevice(db, id, 'Disposable archive device', consentedAt);
    const exported = (await readAccountExport(db, id)).archive;
    assert.equal(exported.legacy.weekends[0].id, weekend.id);
    assert.equal(exported.legacy.plannedActivities[0].activityId, activity.id);
    assert.equal(exported.privacy.deletionRequests.length, 2);
    assert.equal(exported.privacy.devices[0].label, 'Disposable archive device');
    assert.equal('tokenHash' in exported.privacy.devices[0], false);
    assert.equal(await deleteRequestedApplicationAccount(db, id, subject, requestId), true);
    assert.equal(await db.user.count({ where: { id } }), 0);
    assert.equal(await db.plannedActivity.count({ where: { id: legacy.id } }), 0);
    assert.equal(await db.plannerSlot.count({ where: { id: slot.id } }), 0);
    assert.equal(await db.budgetExpense.count({ where: { id: ownExpense.id } }), 0);
    assert.equal(await db.accountDeletionRequest.count({ where: { userId: id } }), 0);
    assert.equal(await db.user.count({ where: { id: owner.id } }), 1);
    assert.equal((await db.budgetExpense.findUniqueOrThrow({ where: { id: 'expense-a' } })).amountMinor, 9007199254740997n);
    assert.equal(await deleteRequestedApplicationAccount(db, id, subject, requestId), false);
    console.log('Verified pending-request application data deletion and unrelated account preservation.');
  }
} finally {
  await db.$disconnect();
}
