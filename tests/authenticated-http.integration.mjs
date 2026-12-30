import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash, randomBytes } from 'node:crypto';
import { verifyOfflineBrowser } from './offline-browser.integration.mjs';
import { createServerClient } from '@supabase/ssr';
import { PrismaClient } from '@prisma/client';

const database = new URL(process.env.DATABASE_URL);
assert.equal(database.hostname, '127.0.0.1');
assert.equal(database.username, 'escapade_test');
assert.equal(database.pathname, '/escapade_m0');

const users = [1, 2].map(number => ({
  id: '00000000-0000-4000-8000-' + String(number + 10).padStart(12, '0'),
  email: 'http-fixture-' + number + '@example.test', aud: 'authenticated', role: 'authenticated',
  email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {},
}));
const byToken = new Map(users.map((user, index) => ['synthetic-fixture-token-' + index, user]));

const recoveryUser = { ...users[0], id: '00000000-0000-4000-8000-000000000031',
  email: 'recovery-fixture@example.test' };
const recoveryToken = 'synthetic-recovery-token';
byToken.set(recoveryToken, recoveryUser);
const reviewOperators = [41, 42].map(number => ({
  ...users[0], id: '00000000-0000-4000-8000-' + String(number).padStart(12, '0'),
  email: 'review-fixture-' + number + '@example.test',
}));
reviewOperators.forEach((user, index) => byToken.set('synthetic-review-token-' + index, user));
let recoveryPassword = 'fixture-password';
let recoveryChallenge;
let authUserRequests = 0;
const auth = createServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json');
  if (request.headers.origin === origin) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Allow-Headers', request.headers['access-control-request-headers'] ?? 'authorization, apikey');
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  }
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
  const send = (status, body) => {
    response.statusCode = status;
    response.end(JSON.stringify(body));
  };
  if (request.url?.startsWith('/auth/v1/recover?') && request.method === 'POST') {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const input = JSON.parse(raw);
    assert.equal(new URL(request.url, origin).searchParams.get('redirect_to'), origin + '/reset-password');
    assert.equal(input.email, recoveryUser.email);
    recoveryChallenge = input.code_challenge;
    send(200, {});
    return;
  }
  if (request.url === '/auth/v1/token?grant_type=pkce' && request.method === 'POST') {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const { auth_code, code_verifier } = JSON.parse(raw);
    if (auth_code === 'fixture-recovery-code' && recoveryChallenge &&
        createHash('sha256').update(code_verifier).digest('base64url') === recoveryChallenge) {
      recoveryChallenge = undefined;
      send(200, { access_token: recoveryToken, refresh_token: 'fixture-recovery-refresh',
        token_type: 'bearer', expires_in: 3600, user: recoveryUser });
      return;
    }
  }
  if (request.url === '/auth/v1/user' && request.method === 'PUT' &&
      request.headers.authorization === 'Bearer ' + recoveryToken) {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    recoveryPassword = JSON.parse(raw).password;
    send(200, recoveryUser);
    return;
  }
  if (request.url === '/auth/v1/user' && request.method === 'PUT') {
    const user = byToken.get(request.headers.authorization?.replace(/^Bearer /, ''));
    let raw = '';
    for await (const chunk of request) raw += chunk;
    if (user) {
      user.user_metadata = { ...user.user_metadata, ...JSON.parse(raw).data };
      send(200, user);
      return;
    }
  }
  if (request.url === '/auth/v1/signup' && request.method === 'POST') {
    try {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const { email } = JSON.parse(raw);
      if (email === 'signup-limited@example.test') {
        send(429, { code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' });
        return;
      }
      if (email === 'signup-pending@example.test') {
        send(200, { ...users[0], id: '00000000-0000-4000-8000-000000000021', email, email_confirmed_at: null });
        return;
      }
    } catch { /* Return fixture denial below. */ }
  }
  if (request.url === '/auth/v1/token?grant_type=password' && request.method === 'POST') {
    try {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const { email, password } = JSON.parse(raw);
      const entry = [...byToken].find(([, user]) => user.email === email);
      if (entry && password === (entry[1] === recoveryUser ? recoveryPassword : 'fixture-password')) {
        send(200, { access_token: entry[0], refresh_token: 'fixture-refresh', token_type: 'bearer',
          expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: entry[1] });
        return;
      }
    } catch { /* Return fixture denial below. */ }
  }
  if (request.url?.startsWith('/auth/v1/logout?') && request.method === 'POST' &&
      byToken.has(request.headers.authorization?.replace(/^Bearer /, ''))) {
    response.writeHead(204);
    response.end();
    return;
  }
  if (request.url === '/auth/v1/user' && request.method === 'GET') {
    authUserRequests++;
    const user = byToken.get(request.headers.authorization?.replace(/^Bearer /, ''));
    if (user) { send(200, user); return; }
  }
  send(401, { code: 'invalid_credentials', msg: 'Fixture credentials rejected' });
});
auth.listen(0, '127.0.0.1');
await once(auth, 'listening');

const authUrl = 'http://127.0.0.1:' + auth.address().port;
const key = 'fixture-anon-key';
const consumerToken = randomBytes(32).toString('base64url');
const foreignConsumerToken = randomBytes(32).toString('base64url');
const consumerHashes = JSON.stringify({
  'fixture-consumer': createHash('sha256').update(consumerToken).digest('hex'),
  'foreign-consumer': createHash('sha256').update(foreignConsumerToken).digest('hex'),
});
const browserFeaturesEnabled = Boolean(process.env.ESCAPADE_BROWSER_PATH) || process.env.ESCAPADE_MANUAL_BROWSER === 'true';
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ESCAPADE_LOCAL_AI_ENABLED: 'false',
  NEXT_PUBLIC_ESCAPADE_LOCAL_AI_ENABLED: browserFeaturesEnabled ? 'true' : 'false',
  CRON_SECRET: 'synthetic-ingestion-token',
  ESCAPADE_AVAILABILITY_CONSUMERS: 'fixture-consumer,foreign-consumer',
  ESCAPADE_RESERVATIONS_ENABLED: 'true',
  ESCAPADE_INVENTORY_OPERATIONS_ENABLED: 'true',
  ESCAPADE_INVENTORY_OPERATOR_SUBJECTS: reviewOperators[0].id,
  ESCAPADE_MERCHANT_ONBOARDING_ENABLED: 'true',
  ESCAPADE_MERCHANT_DRAFTS_ENABLED: 'true',
  ESCAPADE_MERCHANT_LISTINGS_ENABLED: 'true',
  ESCAPADE_MERCHANT_REFERRAL_ORIGINS: 'https://merchant.example',
  ESCAPADE_MERCHANT_LISTING_READER_SUBJECTS: users[1].id,
  ESCAPADE_MERCHANT_REVIEW_ENABLED: 'true',
  ESCAPADE_MERCHANT_REVIEW_SUBJECTS: reviewOperators[0].id,
  ESCAPADE_PRIVATE_GROUPS_ENABLED: 'true',
  ESCAPADE_GROUP_MESSAGES_ENABLED: 'true',
  ESCAPADE_GROUP_REPORTS_ENABLED: 'true',
  ESCAPADE_GROUP_REPORT_REVIEW_ENABLED: 'true',
  ESCAPADE_GROUP_REPORT_REVIEW_SUBJECTS: reviewOperators.map(user => user.id).join(','),
  NEXT_PUBLIC_ESCAPADE_GROUP_MESSAGES_ENABLED: browserFeaturesEnabled ? 'true' : 'false',
  NEXT_PUBLIC_ESCAPADE_GROUP_REPORTS_ENABLED: browserFeaturesEnabled ? 'true' : 'false',
  ESCAPADE_AVAILABILITY_TRANSPORT_ENABLED: 'true',
  ESCAPADE_AVAILABILITY_CONSUMER_HASHES: consumerHashes,
  ESCAPADE_EVENT_INGESTION_SOURCES: '',
  EVENTBRITE_API_KEY: 'synthetic-disabled-eventbrite',
  TICKETMASTER_API_KEY: 'synthetic-disabled-ticketmaster',
  GOOGLE_MAPS_API_KEY: 'synthetic-disabled-google',
  NEXT_PUBLIC_SUPABASE_URL: authUrl, NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
  NEXT_PUBLIC_ESCAPADE_WEATHER_ENABLED: 'true', ESCAPADE_REQUIRE_SYNC_DEVICE: 'true' };
const port = process.env.ESCAPADE_HTTP_FIXTURE_PORT ?? '37613';
const origin = 'http://127.0.0.1:' + port;
env.NEXT_PUBLIC_APP_URL = origin;
const next = 'node_modules/next/dist/bin/next';
const privateCachePaths = new Set([
  '/api/ai/plan-weekend',
  '/api/user/profile',
  '/api/v1/activities',
  '/api/v1/budgets',
  '/api/v1/places',
  '/api/v1/planner/itineraries',
  '/api/v1/planner/progress',
]);

function requiresPrivateCachePolicy(path) {
  const pathname = new URL(path, origin).pathname;
  return privateCachePaths.has(pathname) || /^\/api\/v1\/budgets\/[^/]+\/commitments(?:\/[^/]+)?$/.test(pathname);
}

async function signIn(user) {
  const jar = new Map();
  const client = createServerClient(authUrl, key, { cookies: {
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    setAll: updates => updates.forEach(({ name, value }) => jar.set(name, value)),
  } });
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: 'fixture-password' });
  assert.equal(error, null);
  assert.ok(jar.size > 0);
  return Array.from(jar, ([name, value]) => name + '=' + encodeURIComponent(value)).join('; ');
}

async function request(cookie, method, path, expected, body, extraHeaders = {}) {
  const response = await fetch(origin + path, {
    method, redirect: 'manual', headers: {
      ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }),
      ...extraHeaders,
    },
    ...(body && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(15000),
  });
  const raw = await response.text();
  assert.equal(response.status, expected, method + ' ' + path + ': ' + raw.slice(0, 500));
  if (requiresPrivateCachePolicy(path)) {
    assert.match(response.headers.get('cache-control') ?? '', /(?:^|,\s*)no-store(?:,|$)/i,
      method + ' ' + path + ' cache policy');
  }
  return raw && JSON.parse(raw);
}

function oversizedJsonBody(limit) {
  return { padding: 'x'.repeat(limit) };
}

let app;
async function stopApp() {
  if (app && app.exitCode === null && app.signalCode === null) {
    const exited = once(app, 'exit');
    app.kill();
    await exited;
  }
}

async function startApp(databaseUrl = env.DATABASE_URL, transport = env.ESCAPADE_AVAILABILITY_TRANSPORT_ENABLED,
  groups = env.ESCAPADE_PRIVATE_GROUPS_ENABLED, reservations = env.ESCAPADE_RESERVATIONS_ENABLED,
  hashes = env.ESCAPADE_AVAILABILITY_CONSUMER_HASHES, localModelOrigin, review = env.ESCAPADE_GROUP_REPORT_REVIEW_ENABLED,
  inventoryOperations = env.ESCAPADE_INVENTORY_OPERATIONS_ENABLED, featureOverrides = {}) {
  app = spawn(process.execPath, [next, 'start', '--hostname', '127.0.0.1', '--port', port], {
    env: { ...env, DATABASE_URL: databaseUrl, ESCAPADE_AVAILABILITY_TRANSPORT_ENABLED: transport,
      ESCAPADE_PRIVATE_GROUPS_ENABLED: groups, ESCAPADE_RESERVATIONS_ENABLED: reservations,
      ESCAPADE_AVAILABILITY_CONSUMER_HASHES: hashes,
      ESCAPADE_GROUP_REPORT_REVIEW_ENABLED: review,
      ESCAPADE_INVENTORY_OPERATIONS_ENABLED: inventoryOperations,
      ...featureOverrides,
      ...(localModelOrigin && { ESCAPADE_LOCAL_AI_ENABLED: 'true', OLLAMA_BASE_URL: localModelOrigin }) },
    stdio: 'inherit', windowsHide: true,
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Local app did not become ready')), 20000);
    app.once('exit', code => { clearTimeout(timeout); reject(new Error('Local app exited: ' + code)); });
    async function poll() {
      try {
        const response = await fetch(origin + '/api/v1/budgets', { signal: AbortSignal.timeout(1000) });
        if (response.status === 401) { clearTimeout(timeout); resolve(); return; }
      } catch { /* Retry while the local server starts. */ }
      if (app.exitCode === null && app.signalCode === null) setTimeout(poll, 250);
    }
    poll();
  });
}

async function verifyHealth(status, outcome, cookie = "") {
  const response = await fetch(origin + '/api/health', {
    headers: cookie ? { Cookie: cookie } : {}, signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { status: outcome });
}

try {
  // The isolated Windows verifier uses the supported webpack builder because
  // Turbopack cannot reliably create its Prisma junctions in this workspace.
  const build = spawn(process.execPath, [next, 'build', '--webpack'], { env, stdio: 'inherit', windowsHide: true });
  const [exit] = await once(build, 'exit');
  assert.equal(exit, 0, 'Production build');
  const readinessDatabaseName = 'escapade_readiness_' + randomBytes(16).toString('hex');
  const missingDatabase = new URL(database);
  missingDatabase.pathname = '/' + readinessDatabaseName;
  const maintenanceDatabase = new URL(database);
  maintenanceDatabase.pathname = '/postgres';
  const maintenance = new PrismaClient({ datasourceUrl: maintenanceDatabase.toString() });
  let readinessDatabaseCreated = false;
  const transportPath = '/api/v1/integrations/availability';
  try {
    await startApp(missingDatabase.toString(), 'false', 'false', 'false', undefined, undefined, 'false', 'false');
    await request('', 'POST', '/api/v1/reservations', 404, {});
    await request('', 'GET', '/api/v1/planning-groups', 404);
    await request('', 'POST', '/api/v1/planning-groups/reports', 404, {});
    await request('', 'GET', '/api/v1/operations/group-reports', 404);
    await request('', 'GET', '/api/v1/operations/inventory', 404);
    await request('', 'POST', transportPath, 404, {});
    await verifyHealth(503, 'unhealthy');
    // PostgreSQL cannot bind an identifier. This name contains only a fixed prefix and random hex.
    await maintenance.$executeRawUnsafe('CREATE DATABASE ' + readinessDatabaseName);
    readinessDatabaseCreated = true;
    await verifyHealth(200, 'healthy');
    await maintenance.$executeRawUnsafe('ALTER DATABASE ' + readinessDatabaseName + ' ALLOW_CONNECTIONS false');
    await maintenance.$queryRaw`
      SELECT pg_terminate_backend(pid, 5000) AS terminated
      FROM pg_stat_activity WHERE datname = ${readinessDatabaseName}
    `;
    const runningProcess = app;
    await verifyHealth(503, 'unhealthy');
    await maintenance.$executeRawUnsafe('ALTER DATABASE ' + readinessDatabaseName + ' ALLOW_CONNECTIONS true');
    await verifyHealth(200, 'healthy');
    assert.equal(app, runningProcess);
    assert.equal(app.exitCode, null);
    console.log('Verified readiness recovery from startup and runtime database outages without restarting the application.');
  } finally {
    try {
      await stopApp();
      if (readinessDatabaseCreated) await maintenance.$executeRawUnsafe('DROP DATABASE ' + readinessDatabaseName);
    } finally {
      await maintenance.$disconnect();
    }
  }
  await startApp();
  await verifyHealth(200, 'healthy');
  const healthCookie = await signIn(users[0]);
  const authRequestsBeforeHealth = authUserRequests;
  await verifyHealth(200, 'healthy', healthCookie);
  assert.equal(authUserRequests, authRequestsBeforeHealth, 'readiness must not call Auth even with a session cookie');
  const loginPage = await fetch(origin + '/login', { signal: AbortSignal.timeout(15000) });
  assert.equal(loginPage.status, 200);
  assert.equal(loginPage.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(loginPage.headers.get('x-frame-options'), 'DENY');
  assert.equal(loginPage.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(loginPage.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
  const policy = loginPage.headers.get('content-security-policy');
  const nonce = /script-src 'self' 'nonce-([A-Za-z0-9+/=]+)'/.exec(policy)?.[1];
  assert.ok(nonce);
  assert.equal(policy, "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'; connect-src 'self' " +
    authUrl + " https://api.open-meteo.com; script-src 'self' 'nonce-" + nonce + "'; script-src-attr 'none'");
  assert.match(loginPage.headers.get('cache-control'), /no-store/);
  const loginHtml = await loginPage.text();
  const inlineScripts = [...loginHtml.matchAll(/<script\b([^>]*)>([^<]+)<\/script>/g)];
  assert.ok(inlineScripts.length);
  assert.ok(inlineScripts.every(([, attributes]) => attributes.includes('nonce="' + nonce + '"')));
  const anotherLogin = await fetch(origin + '/login', { signal: AbortSignal.timeout(15000) });
  assert.ok(!anotherLogin.headers.get('content-security-policy').includes(nonce));
  await anotherLogin.text();
  const offlinePage = await fetch(origin + '/offline.html', { signal: AbortSignal.timeout(15000) });
  assert.match(offlinePage.headers.get('content-security-policy'), /script-src 'none'/);
  assert.match(offlinePage.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(offlinePage.headers.get('referrer-policy'), 'no-referrer');
  await offlinePage.text();

  const [owner, other] = await Promise.all(users.map(signIn));
  const guestDiscoverPage = await fetch(origin + '/discover', { signal: AbortSignal.timeout(15000) });
  assert.equal(guestDiscoverPage.status, 200, 'guest discovery page must be publicly reachable');
  await request('', 'GET', '/api/v1/budgets', 401);
  const ingest = origin + '/api/events/ingest';
  const operator = { Authorization: 'Bearer synthetic-ingestion-token' };
  assert.equal((await fetch(ingest, { signal: AbortSignal.timeout(15000) })).status, 401);
  assert.equal((await fetch(ingest, { headers: operator, signal: AbortSignal.timeout(15000) })).status, 503);
  await request(owner, 'POST', '/api/events/ingest', 401, {});
  const invalidIngestion = await fetch(ingest, {
    method: 'POST', headers: { ...operator, 'Content-Type': 'application/json' },
    body: '{', signal: AbortSignal.timeout(15000),
  });
  assert.equal(invalidIngestion.status, 400);
  assert.equal(invalidIngestion.headers.get('cache-control'), 'no-store');
  await request('', 'POST', '/api/events/ingest', 413, oversizedJsonBody(4096), operator);
  assert.deepEqual(await request('', 'POST', '/api/events/ingest', 503, {}, operator),
    { error: 'Event ingestion unavailable' });
  const foreignOrigin = { Origin: 'https://foreign.example.test', 'Sec-Fetch-Site': 'same-site' };
  const sameOrigin = { Origin: origin, 'Sec-Fetch-Site': 'same-origin' };
  const budget = { currency: 'USD', limitMinor: '10000',
    startsAt: new Date(Date.now() - 86_400_000).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString() };
  assert.equal((await request(owner, 'POST', '/api/v1/budgets', 403, budget, foreignOrigin)).code, 'origin_denied');
  assert.equal((await request(owner, 'POST', '/api/v1/budgets', 403, budget, { Origin: 'null' })).code, 'origin_denied');
  await request(owner, 'POST', '/api/v1/budgets', 413, oversizedJsonBody(4096), sameOrigin);
  const created = await request(owner, 'POST', '/api/v1/budgets', 201, budget, sameOrigin);
  const otherBudget = await request(other, 'POST', '/api/v1/budgets', 201, budget);
  const path = '/api/v1/budgets/' + created.budget.id;

  await request(owner, 'POST', '/api/v1/activities', 413, oversizedJsonBody(4096));
  const { activity } = await request(owner, 'POST', '/api/v1/activities', 201, {
    operationId: 'http-activity', title: 'Private activity', category: 'Art', costMinor: '1250',
  });
  assert.equal((await request(other, 'GET', '/api/v1/activities', 200)).activities.length, 0);

  const { goal } = await request(owner, 'POST', '/api/goals', 201, {
    title: 'One synced completion', type: 'short_term', unit: 'check-ins', targetValue: 1, syncedCompletion: true,
  });
  const slot = { operationId: 'http-slot', title: 'Private activity', timeZone: 'UTC', customActivityId: activity.id,
    startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 60_000).toISOString() };
  await request(other, 'POST', '/api/v1/planner/slots', 403, { ...slot, expectedSubject: users[0].id });
  await request(other, 'POST', '/api/v1/planner/slots', 404, slot);
  await request(owner, 'POST', '/api/v1/planner/slots', 413, oversizedJsonBody(16 * 1024));
  const { slot: scheduled } = await request(owner, 'POST', '/api/v1/planner/slots', 201, slot);
  await request(owner, 'POST', '/api/v1/planner/slots', 200, { ...slot, expectedSubject: users[0].id });
  await request(other, 'GET', path + '/summary', 404);
  const commitment = { operationId: 'http-commitment', plannerSlotId: scheduled.id, amountMinor: '1250' };
  await request(other, 'POST', path + '/commitments', 404, commitment);
  await request(owner, 'POST', path + '/commitments', 413, oversizedJsonBody(4096));
  const linked = await request(owner, 'POST', path + '/commitments', 201, commitment);
  assert.equal((await request(owner, 'GET', path + '/summary', 200)).budget.outstandingMinor, '1250');
  const payment = { commitmentId: linked.commitment.id, amountMinor: '1199', occurredAt: new Date().toISOString(), category: '  Tickets  ' };
  await request(owner, 'POST', path + '/expenses', 413, oversizedJsonBody(16 * 1024));
  const paid = await request(owner, 'POST', path + '/expenses', 201, payment);
  assert.equal(paid.expense.category, 'Tickets');
  const paidCategoryPath = path + '/expenses/' + paid.expense.id + '/category';
  const ownerBinding = { 'X-Escapade-Subject': users[0].id };
  await request(owner, 'PATCH', paidCategoryPath, 413, oversizedJsonBody(4096), ownerBinding);
  await request(owner, 'PATCH', paidCategoryPath, 204, { category: 'Admission', expectedRevision: 0 }, ownerBinding);
  assert.equal((await request(owner, 'POST', path + '/expenses', 200, payment)).expense.category, 'Admission');
  await request(owner, 'POST', path + '/expenses', 409, { ...payment, category: 'Admission' });
  const { budget: summary, pace } = await request(owner, 'GET', path + '/summary', 200);
  assert.equal(summary.remainingMinor, '8801');
  assert.equal(summary.outstandingMinor, '0');
  assert.ok(BigInt(pace.projectedMinor) > BigInt(summary.spentMinor));

  const completion = '/api/v1/planner/slots/' + scheduled.id + '/completion';
  await request(other, 'PUT', completion, 404, { reflection: 'Denied' });
  await request(owner, 'PUT', completion, 200, { reflection: 'Fixture-only private reflection' });
  await request(owner, 'PUT', completion, 409, { reflection: 'Stale edit', previousReflection: null });
  const reflectionReplay = { ...ownerBinding, 'X-Escapade-Planner-Replay': '1',
    'X-Escapade-Slot-Revision': String(scheduled.revision) };
  const reflectionDraft = { reflection: 'Fixture queued reflection', previousReflection: 'Fixture-only private reflection' };
  await request(owner, 'PUT', completion, 403, reflectionDraft, reflectionReplay);
  const devicePath = '/api/v1/planner/devices';
  await request(owner, 'POST', devicePath, 413, oversizedJsonBody(4096), ownerBinding);
  const enrolled = await fetch(origin + devicePath, { method: 'POST', headers: { Cookie: owner, ...ownerBinding },
    signal: AbortSignal.timeout(15000) });
  assert.equal(enrolled.status, 201);
  const { currentDeviceId } = await enrolled.json();
  const deviceCookie = enrolled.headers.get('set-cookie').split(';')[0];
  const deviceSession = owner + '; ' + deviceCookie;
  await request(deviceSession, 'DELETE', devicePath, 413, oversizedJsonBody(4096), ownerBinding);
  await request(deviceSession, 'PUT', completion, 400, { reflection: reflectionDraft.reflection }, reflectionReplay);
  assert.equal((await request(deviceSession, 'PUT', completion, 409, reflectionDraft,
    { ...reflectionReplay, 'X-Escapade-Slot-Revision': String(scheduled.revision + 1) })).code, 'slot_stale');
  const syncedReflection = await request(deviceSession, 'PUT', completion, 200, reflectionDraft, reflectionReplay);
  assert.deepEqual(await request(deviceSession, 'PUT', completion, 200, reflectionDraft, reflectionReplay), syncedReflection);
  await request(owner, 'PUT', completion, 200, { reflection: 'Fixture-only private reflection' });
  await request(owner, 'DELETE', devicePath, 204, { id: currentDeviceId }, ownerBinding);
  await request(deviceSession, 'PUT', completion, 403, reflectionDraft, reflectionReplay);
  const completedAt = (await request(owner, 'PUT', completion, 200, { completeOnly: true })).completion.completedAt;
  assert.equal((await request(owner, 'PUT', completion, 200, { completeOnly: true })).completion.completedAt, completedAt);
  assert.equal((await request(owner, 'PUT', completion, 200, { completeOnly: true }, {
    ...ownerBinding, 'X-Escapade-Slot-Revision': String(scheduled.revision),
  })).completion.completedAt, completedAt);
  await request(other, 'PUT', completion, 404, { completeOnly: true });
  await request(other, 'GET', completion, 404);
  assert.equal((await request(owner, 'GET', completion, 200)).completion.reflection, 'Fixture-only private reflection');
  const goals = (await request(owner, 'GET', '/api/goals', 200)).goals;
  assert.equal(goals.find(row => row.id === goal.id).status, 'completed');
  const dashboardGoalsPath = '/api/goals?view=dashboard';
  await request(owner, 'GET', dashboardGoalsPath, 403);
  await request(other, 'GET', dashboardGoalsPath, 403, undefined, ownerBinding);
  const dashboardGoals = await request(owner, 'GET', dashboardGoalsPath, 200, undefined, ownerBinding);
  assert.deepEqual(dashboardGoals.goals, [
    { id: goal.id, title: goal.title, currentValue: 1, targetValue: 1, unit: 'check-ins', status: 'completed' },
  ]);
  assert.deepEqual(await request(other, 'GET', dashboardGoalsPath, 200, undefined, {
    'X-Escapade-Subject': users[1].id,
  }), { goals: [] });
  const manualGoal = (await request(owner, 'POST', '/api/goals', 201, {
    title: 'Synthetic concurrent check-ins', type: 'short_term', category: 'events', targetValue: 3, unit: 'events',
  })).goal;
  const manualGoalPath = '/api/goals/' + manualGoal.id;
  const progressChange = { expectedCurrentValue: 0, currentValue: 1, status: 'active' };
  await request(other, 'PATCH', manualGoalPath, 404, progressChange);
  await request(owner, 'PATCH', manualGoalPath, 400, { ...progressChange, expectedCurrentValue: -1 });
  assert.deepEqual(await request(owner, 'PATCH', manualGoalPath, 403, progressChange,
    { 'X-Escapade-Subject': users[1].id }), { code: 'session_changed' });
  await request(owner, 'PATCH', manualGoalPath, 200, progressChange, { 'X-Escapade-Subject': users[0].id });
  assert.deepEqual(await request(owner, 'PATCH', manualGoalPath, 409, progressChange), { code: 'goal_progress_changed' });
  const freshProgress = await request(owner, 'PATCH', manualGoalPath, 200, { ...progressChange, expectedCurrentValue: 1, currentValue: 2 });
  assert.equal(freshProgress.goal.currentValue, 2);
  await request(owner, 'DELETE', manualGoalPath, 200);
  assert.equal((await request(owner, 'GET', '/api/v1/planner/progress', 200)).summary.completed, 1);
  assert.equal((await request(other, 'GET', '/api/v1/planner/progress', 200)).summary.completed, 0);

  const ownerSubject = { 'X-Escapade-Subject': users[0].id };
  const inviteeSubject = { 'X-Escapade-Subject': users[1].id };
  const preferencesPath = '/api/v1/planner/preferences';
  const preferences = { interests: ['Art'], vibes: ['Culture'], travelMode: 'standard' };
  await request(owner, 'PUT', preferencesPath, 400, { ...preferences, travelMode: 'jetpack' }, ownerSubject);
  await request(owner, 'PUT', preferencesPath, 200, preferences, ownerSubject);
  assert.deepEqual((await request(await signIn(users[0]), 'GET', preferencesPath, 200, undefined, ownerSubject)).preferences, preferences);
  assert.equal((await request(other, 'GET', preferencesPath, 200, undefined, inviteeSubject)).preferences, null);
  const preferenceState = await request(owner, 'GET', preferencesPath, 200, undefined, ownerSubject);
  assert.equal(preferenceState.revision, 1);
  await request(owner, 'PUT', preferencesPath, 400, { ...preferences, expectedRevision: -1 }, ownerSubject);
  const competingPreferences = [
    { interests: ['Art'], vibes: ['Quiet'], travelMode: 'walk' },
    { interests: ['Music'], vibes: ['Social'], travelMode: 'bicycle' },
  ];
  const preferenceResponses = await Promise.all(competingPreferences.map(input => fetch(origin + preferencesPath, {
    method: 'PUT', headers: { Cookie: owner, 'Content-Type': 'application/json', ...ownerSubject },
    body: JSON.stringify({ ...input, expectedRevision: preferenceState.revision }),
  })));
  assert.deepEqual(preferenceResponses.map(response => response.status).sort(), [200, 409]);
  const stalePreferenceResponse = preferenceResponses.find(response => response.status === 409);
  assert.deepEqual(await stalePreferenceResponse.json(), { code: 'stale_preferences' });
  const resolvedPreferenceState = await request(owner, 'GET', preferencesPath, 200, undefined, ownerSubject);
  assert.equal(resolvedPreferenceState.revision, 2);
  const restoredPreferenceState = await request(owner, 'PUT', preferencesPath, 200,
    { ...preferences, expectedRevision: resolvedPreferenceState.revision }, ownerSubject);
  assert.equal(restoredPreferenceState.revision, 3);

  const hourMs = 3_600_000;
  const candidateHour = Math.ceil(Date.now() / hourMs) * hourMs + 3 * hourMs;
  // The browser replay fixture uses the noon UTC slot.
  const hour = new Date(candidateHour).getUTCHours() === 12 ? candidateHour + hourMs : candidateHour;
  const start = new Date(hour);
  const availabilityPath = '/api/v1/planner/availability';
  const availability = { timeZone: 'UTC', windows: [{
    dayOfWeek: start.getUTCDay(), startHour: start.getUTCHours(), endHour: start.getUTCHours() + 1,
  }] };
  await request(owner, 'PUT', availabilityPath, 200, availability, ownerSubject);
  assert.deepEqual((await request(owner, 'GET', availabilityPath, 200, undefined, ownerSubject)).availability, availability);
  assert.equal((await request(other, 'GET', availabilityPath, 200, undefined, inviteeSubject)).availability, null);

  for (const [path, saved] of [[availabilityPath, availability], [preferencesPath, preferences]]) {
    await request('', 'GET', path, 401);
    await request(owner, 'GET', path, 403);
    await request(other, 'GET', path, 403, undefined, ownerSubject);
    await request(other, 'PUT', path, 403, saved, ownerSubject);
    await request(owner, 'PUT', path, 413, { ...saved, excess: 'x'.repeat(16384) }, ownerSubject);
    const response = await fetch(origin + path, { headers: { Cookie: owner, ...ownerSubject } });
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    assert.deepEqual((await response.json())[path.split("/").at(-1)], saved);
  }

  const currentAvailability = await request(owner, 'GET', availabilityPath, 200, undefined, ownerSubject);
  assert.equal(currentAvailability.revision, 1);
  await request(owner, 'PUT', availabilityPath, 400, { ...availability, expectedRevision: -1 }, ownerSubject);
  await request(owner, 'PUT', availabilityPath, 400, { ...availability, expectedRevision: null }, ownerSubject);
  const concurrentAvailability = ['America/New_York', 'Europe/Paris'].map(timeZone => ({ ...availability, timeZone }));
  const responses = await Promise.all(concurrentAvailability.map(input => fetch(origin + availabilityPath, {
    method: 'PUT', headers: { Cookie: owner, 'Content-Type': 'application/json', ...ownerSubject },
    body: JSON.stringify({ ...input, expectedRevision: currentAvailability.revision }),
  })));
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  const winner = responses.findIndex(response => response.status === 200);
  const savedAvailability = await responses[winner].json();
  assert.deepEqual(savedAvailability, { availability: concurrentAvailability[winner], revision: currentAvailability.revision + 1 });
  assert.deepEqual(await responses[1 - winner].json(), { code: 'stale_availability' });
  assert.deepEqual(await request(owner, 'GET', availabilityPath, 200, undefined, ownerSubject), savedAvailability);
  assert.deepEqual(await request(other, 'GET', availabilityPath, 200, undefined, inviteeSubject),
    { availability: null, revision: 0 });
  await request(owner, 'PUT', availabilityPath, 200, { ...availability, expectedRevision: savedAvailability.revision }, ownerSubject);

  const fixtureDb = new PrismaClient();
  const memoryPath = '/api/v1/ai/memory';
  const interest = { interest: 'Printmaking' };
  await request('', 'GET', memoryPath, 401);
  const privateUnauthenticatedMemory = await fetch(origin + memoryPath);
  assert.equal(privateUnauthenticatedMemory.status, 401);
  assert.equal(privateUnauthenticatedMemory.headers.get('Cache-Control'), 'private, no-store');
  const initialMemory = await fetch(origin + memoryPath, { headers: { Cookie: owner } });
  assert.equal(initialMemory.status, 200);
  assert.equal(initialMemory.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await initialMemory.json(), { allowed: false, items: [] });
  await request(owner, 'POST', memoryPath, 403, interest, ownerSubject);
  await request(owner, 'PUT', memoryPath, 403, { allowed: true }, inviteeSubject);
  assert.deepEqual(await request(owner, 'GET', memoryPath, 200, undefined, ownerSubject), { allowed: false, items: [] });
  const memoryConsentResponse = await fetch(origin + memoryPath, { method: 'PUT', headers: {
    Cookie: owner, 'Content-Type': 'application/json', ...ownerSubject,
  },
    body: JSON.stringify({ allowed: true }) });
  assert.equal(memoryConsentResponse.status, 200);
  assert.equal(memoryConsentResponse.headers.get('Cache-Control'), 'private, no-store');
  const oversizedMemory = await fetch(origin + memoryPath, { method: 'POST', headers: {
    Cookie: owner, 'Content-Type': 'application/json', ...ownerSubject,
  }, body: JSON.stringify({ interest: 'Printmaking', extra: 'x'.repeat(8192) }) });
  assert.equal(oversizedMemory.status, 413);
  assert.equal(oversizedMemory.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await request(owner, 'GET', memoryPath, 200), { allowed: true, items: [] });
  const createMemory = await fetch(origin + memoryPath, { method: 'POST', headers: {
    Cookie: owner, 'Content-Type': 'application/json', ...ownerSubject,
  }, body: JSON.stringify(interest) });
  assert.equal(createMemory.status, 201);
  assert.equal(createMemory.headers.get('Cache-Control'), 'private, no-store');
  const { item: firstMemory } = await createMemory.json();
  assert.equal((await request(owner, 'POST', memoryPath, 200, interest)).item.id, firstMemory.id);
  assert.deepEqual(await request(other, 'GET', memoryPath, 200), { allowed: false, items: [] });
  const foreignDelete = await fetch(origin + memoryPath + '/' + firstMemory.id, { method: 'DELETE',
    headers: { Cookie: other, ...inviteeSubject } });
  assert.equal(foreignDelete.status, 404);
  assert.equal(foreignDelete.headers.get('Cache-Control'), 'private, no-store');
  const deleteMemory = await fetch(origin + memoryPath + '/' + firstMemory.id, { method: 'DELETE',
    headers: { Cookie: owner, ...ownerSubject } });
  assert.equal(deleteMemory.status, 204);
  assert.equal(deleteMemory.headers.get('Cache-Control'), 'private, no-store');
  const { item: expiringMemory } = await request(owner, 'POST', memoryPath, 201, interest);
  const { item: activeMemory } = await request(owner, 'POST', memoryPath, 201, { interest: 'Ceramics' });
  const catalogEvent = (name, startTime, minutes = 30) => ({
    id: 'http-itinerary-' + name.replaceAll(' ', '-'), sourceId: name, sourceName: 'local-test-fixture',
    sourceCheckedAt: new Date(),
    title: 'Synthetic art itinerary ' + name, category: 'Arts', tags: [],
    startDateTime: new Date(startTime), endDateTime: new Date(startTime + minutes * 60_000),
    costMinor: 725n, currency: 'USD', lat: 42.3314, lng: -83.0458,
    url: 'https://example.test/' + name,
  });
  try {
    await fixtureDb.plannerMemory.update({
      where: { id: expiringMemory.id }, data: { expiresAt: new Date(0) },
    });
    assert.deepEqual((await request(owner, 'GET', memoryPath, 200)).items.map(item => item.id), [activeMemory.id]);
    for (const args of [[], ['--apply']]) {
      const cleanup = spawn(process.execPath, ['scripts/cleanup-planner-memory.mjs', ...args], {
        env, stdio: 'inherit', windowsHide: true,
      });
      assert.deepEqual(await once(cleanup, 'exit'), [0, null]);
      const expired = await fixtureDb.plannerMemory.findUnique({ where: { id: expiringMemory.id } });
      assert.equal(Boolean(expired), args.length === 0);
      assert.ok(await fixtureDb.plannerMemory.findUnique({ where: { id: activeMemory.id } }));
    }
    const { item: renewedMemory } = await request(owner, 'POST', memoryPath, 201, interest);
    assert.notEqual(renewedMemory.id, expiringMemory.id);
    await request(owner, 'PUT', memoryPath, 200, { allowed: false });
    assert.equal(await fixtureDb.plannerMemory.findUnique({ where: { id: renewedMemory.id } }), null);
    assert.deepEqual(await request(owner, 'GET', memoryPath, 200), { allowed: false, items: [] });
    await fixtureDb.externalEvent.createMany({
      data: [
        catalogEvent('available', hour),
        { ...catalogEvent('money exact', hour), lat: 60, lng: 60, costMinor: 1075n },
        { ...catalogEvent('money high range', hour), lat: 60, lng: 60, costMinor: 500n, costMaxMinor: 1150n },
        { ...catalogEvent('money foreign', hour), lat: 60, lng: 60, costMinor: 100n, currency: 'EUR' },
        { ...catalogEvent('no admission', hour), lat: 60, lng: 60, costMinor: 0n, isFree: true },
        { ...catalogEvent('unavailable', hour + hourMs), sourceCheckedAt: new Date(Date.now() - 2 * 86_400_000),
          url: 'http://example.test/unavailable', imageUrl: 'http://example.test/unavailable.png' },
        catalogEvent('printmaking', hour + 60_000),
        { ...catalogEvent('rare archive stale', hour + 120_000), sourceCheckedAt: new Date(Date.now() - 2 * 86_400_000) },
        { ...catalogEvent('rare archive unknown', hour + 180_000), sourceCheckedAt: null },
        { ...catalogEvent('saved far away', hour + 45 * 86_400_000), lat: 34, lng: -118, category: 'Budget filter fixture', currency: 'JPY', costMinor: 1250n },
        { ...catalogEvent('far USD range', hour + 45 * 86_400_000), lat: 34, lng: -118, category: 'Budget filter fixture', costMinor: 1000n, costMaxMinor: 2500n },
        { ...catalogEvent('far USD exact below', hour + 45 * 86_400_000), lat: 34, lng: -118, category: 'Budget filter fixture', costMinor: 1499n },
        { ...catalogEvent('far USD exact limit', hour + 45 * 86_400_000), lat: 34, lng: -118, category: 'Budget filter fixture', costMinor: 1500n },
        { ...catalogEvent('far USD one cent over', hour + 45 * 86_400_000), lat: 34, lng: -118, category: 'Budget filter fixture', costMinor: 1501n },
        { ...catalogEvent('far free listing', hour + 45 * 86_400_000), lat: 34, lng: -118, category: 'Budget filter fixture', costMinor: 0n, isFree: true },
        { ...catalogEvent('saved inactive', hour), status: 'inactive' },
        { ...catalogEvent('zero coordinates', hour), lat: 0, lng: 0 },
        { ...catalogEvent('outside circle one', hour - 120_000), lat: 0.4, lng: 0.4 },
        { ...catalogEvent('outside circle two', hour - 60_000), lat: -0.4, lng: -0.4 },
        { ...catalogEvent('date line', hour), lat: 10, lng: -179.9, isFree: true },
        { ...catalogEvent('virtual no coordinates', hour + 60_000), lat: null, lng: null,
          isVirtual: true, category: 'Remote', sourceCheckedAt: null },
        ...Array.from({ length: 150 }, (_, index) => ({
          ...catalogEvent('earlier date line ' + index, hour - 60_000),
          lat: 10,
          lng: -179.9,
          sourceCheckedAt: index < 148 ? new Date(Date.now() - 2 * 86_400_000)
            : index === 148 ? null : new Date(Date.now() + 86_400_000),
        })),
        { ...catalogEvent('within budget window', hour), lat: 20, lng: 20 },
        { ...catalogEvent('within availability window', hour), lat: 30, lng: 30 },
        { ...catalogEvent('within price limit', hour + 60_000), lat: 35, lng: 35, costMinor: 1000n },
        { ...catalogEvent('travel first', hour, 10), lat: 50, lng: 10 },
        { ...catalogEvent('travel too far', hour + 10 * 60_000, 5), lat: 50, lng: 10.3 },
        { ...catalogEvent('travel second', hour + 25 * 60_000, 10), lat: 50, lng: 10.01 },
        ...Array.from({ length: 150 }, (_, index) => ({
          ...catalogEvent('ineligible price ' + index, hour),
          lat: 35, lng: 35,
          ...(index < 148 ? { costMaxMinor: 1100n } : index === 148 ? { currency: 'EUR' } : { costMinor: 7251n }),
        })),
        { ...catalogEvent('after occupied time', hour + 30 * 60_000), lat: 40, lng: 40 },
        ...Array.from({ length: 150 }, (_, index) => ({
          ...catalogEvent('overlapping commitment ' + index, hour),
          lat: 40, lng: 40,
        })),
        ...Array.from({ length: 150 }, (_, index) => ({
          ...catalogEvent('before availability ' + index, hour - hourMs),
          lat: 30, lng: 30,
        })),
        ...Array.from({ length: 150 }, (_, index) => ({
          ...catalogEvent('budget overrun ' + index, hour - 60_000),
          lat: 20, lng: 20,
          endDateTime: new Date(Date.parse(budget.endsAt) + hourMs),
        })),
      ],
    });
  } finally {
    await fixtureDb.$disconnect();
  }

  const planning = { message: 'Plan an art itinerary', budgetId: created.budget.id, budgetRemainingMinor: '0' };
  const { events: listings } = await request('', 'GET', '/api/events', 200);
  const byId = new Map(listings.map(row => [row.id, row]));
  assert.equal(byId.get('http-itinerary-available').sourceStatus.freshness, 'recent');
  assert.equal(byId.get('http-itinerary-available').costMinor, '725');
  assert.equal(byId.get('http-itinerary-available').costMaxMinor, null);
  assert.equal(byId.get('http-itinerary-available').cost, '7.25');
  assert.equal(byId.get('http-itinerary-unavailable').sourceStatus.freshness, 'stale');
  assert.equal(byId.get('http-itinerary-unavailable').url, '');
  assert.equal(byId.get('http-itinerary-unavailable').imageUrl, null);
  assert.equal(byId.get('http-itinerary-rare-archive-unknown').sourceStatus.freshness, 'unknown');
  const savedQuery = new URLSearchParams([
    ['id', 'http-itinerary-saved-far-away'], ['id', 'http-itinerary-saved-inactive'],
    ['id', 'http-itinerary-unavailable'], ['id', 'http-itinerary-unavailable'], ['id', 'missing'],
  ]);
  const savedResponse = await fetch(origin + '/api/events?' + savedQuery, { signal: AbortSignal.timeout(15000) });
  assert.equal(savedResponse.status, 200);
  assert.equal(savedResponse.headers.get('cache-control'), 'private, no-store');
  const saved = await savedResponse.json();
  assert.equal(saved.count, 2);
  assert.deepEqual(saved.events.map(event => event.id), ['http-itinerary-unavailable', 'http-itinerary-saved-far-away']);
  assert.equal(saved.events[0].imageUrl, null);
  const distantListing = saved.events.find(event => event.id === 'http-itinerary-saved-far-away');
  const listingSlot = {
    catalogEventId: distantListing.id, title: distantListing.title, startsAt: distantListing.startDateTime,
    endsAt: distantListing.endDateTime, operationId: crypto.randomUUID(), timeZone: 'UTC',
  };
  await request(owner, 'POST', '/api/v1/planner/slots', 404, { ...listingSlot, catalogEventId: 'missing' });
  assert.equal((await request(owner, 'POST', '/api/v1/planner/slots', 409, { ...listingSlot, title: 'Changed title' })).code,
    'catalog_event_changed');
  await request(owner, 'POST', '/api/v1/planner/slots', 400, { ...listingSlot, customActivityId: 'custom' });
  await request('', 'GET', '/api/events?id=', 400);
  await request('', 'GET', '/api/events?' + Array(101).fill('id=missing').join('&'), 400);
  for (const query of ['lat=91', 'lng=1west', 'radius=0', 'radius=501', 'days=91', 'limit=101',
    'limit=1.5', 'maxCost=Infinity', 'maxCost=-1', 'maxCost=15.001', 'maxCostMinor=', 'maxCostMinor=01',
    'maxCostMinor=-1', 'maxCostMinor=9223372036854775808', 'free=yes', 'offset=-1', 'offset=10001', 'q=' + 'a'.repeat(101),
    'from=soon', 'to=2020-01-01', 'to=2999-01-01', 'category=' + 'a'.repeat(101)]) {
    await request('', 'GET', '/api/events?' + query, 400);
  }
  for (const query of ['', '?q=a', '?q=' + 'a'.repeat(101)]) await request('', 'GET', '/api/locations' + query, 400);
  for (const body of [{}, { id: '4887398' }, { id: -1 }, { lat: 1, lng: 1 }]) {
    await request('', 'POST', '/api/locations', 400, body, sameOrigin);
  }
  await request('', 'POST', '/api/locations', 413, oversizedJsonBody(1024), sameOrigin);
  await request('', 'POST', '/api/locations', 503, { id: 4887398 }, sameOrigin);
  await request('', 'POST', '/api/locations', 403, { id: 4887398 }, { Origin: 'https://elsewhere.example' });
  const placeSearch = { query: 'sushi', lat: 42.3, lng: -83 };
  await request('', 'POST', '/api/v1/places', 401, placeSearch, sameOrigin);
  for (const body of [{}, { ...placeSearch, query: 'a' }, { ...placeSearch, query: 'a'.repeat(101) }, { ...placeSearch, lat: 91 }, { ...placeSearch, lng: '-83' }]) {
    await request(owner, 'POST', '/api/v1/places', 400, body, sameOrigin);
  }
  await request(owner, 'POST', '/api/v1/places', 413, oversizedJsonBody(1024), sameOrigin);
  // With the day's allowance used, a valid search stops before it could reach Google.
  await fixtureDb.$executeRaw`INSERT INTO "PsAiaConsumerQuota" ("consumerId", "minute", "requests")
    VALUES ('google-places', date_trunc('day', statement_timestamp(), 'America/Los_Angeles') + interval '1 day', 30)`;
  await request(owner, 'POST', '/api/v1/places', 429, placeSearch, sameOrigin);
  const priceSearch = '/api/events?lat=34&lng=-118&days=90&category=Budget+filter+fixture&priceCurrency=USD';
  await request('', 'GET', priceSearch, 400);
  assert.deepEqual((await request('', 'GET', priceSearch + '&maxCost=15', 200)).events.map(event => event.id),
    ['http-itinerary-far-USD-exact-below', 'http-itinerary-far-USD-exact-limit', 'http-itinerary-far-free-listing']);
  assert.deepEqual((await request('', 'GET', priceSearch + '&maxCost=1500', 200)).events.map(event => event.id),
    ['http-itinerary-far-USD-exact-below', 'http-itinerary-far-USD-exact-limit', 'http-itinerary-far-USD-one-cent-over',
      'http-itinerary-far-USD-range', 'http-itinerary-far-free-listing']);
  assert.deepEqual((await request('', 'GET', priceSearch + '&maxCostMinor=1500', 200)).events.map(event => event.id),
    ['http-itinerary-far-USD-exact-below', 'http-itinerary-far-USD-exact-limit', 'http-itinerary-far-free-listing']);
  const searchArea = '/api/events?lat=34&lng=-118&days=90&category=Budget+filter+fixture';
  const listed = (await request('', 'GET', searchArea, 200)).events;
  assert.ok(listed.length > 2);
  assert.deepEqual((await request('', 'GET', searchArea + '&limit=2&offset=1', 200)).events.map(event => event.id),
    listed.slice(1, 3).map(event => event.id));
  const words = listed[0].title.toUpperCase();
  assert.deepEqual((await request('', 'GET', searchArea + '&q=' + encodeURIComponent(words), 200)).events.map(event => event.id),
    listed.filter(event => event.title.toUpperCase().includes(words)).map(event => event.id));
  assert.equal((await request('', 'GET', searchArea + '&q=%25', 200)).count, listed.filter(event => event.title.includes('%')).length);
  const latest = listed.at(-1).startDateTime;
  assert.ok((await request('', 'GET', searchArea + '&from=' + latest, 200)).events.every(event => event.startDateTime >= latest));
  const equator = await request('', 'GET', '/api/events?lat=0&lng=0&limit=1', 200);
  assert.deepEqual(equator.events.map(event => event.id), ['http-itinerary-zero-coordinates']);
  const dateLine = await request('', 'GET', '/api/events?lat=10&lng=179.9&free=true&maxCost=8&category=arts', 200);
  assert.deepEqual(dateLine.events.map(event => event.id), ['http-itinerary-date-line']);
  const remote = await request('', 'GET', '/api/events?lat=90&lng=180&category=remote', 200);
  assert.deepEqual(remote.events.map(event => event.id), ['http-itinerary-virtual-no-coordinates']);
  const unfiltered = await request('', 'GET', '/api/events?lat=10&lng=179.9&limit=1', 200);
  assert.equal(unfiltered.events[0].sourceStatus.freshness, 'stale');
  const listingPage = await fetch(origin + '/events/http-itinerary-unavailable', { signal: AbortSignal.timeout(15000) });
  assert.equal(listingPage.status, 200);
  const listingHtml = await listingPage.text();
  assert.match(listingHtml, /Confirm with source/);
  assert.doesNotMatch(listingHtml, /href="http:\/\/example.test\/unavailable"/);
  const draftPath = '/api/ai/plan-weekend';
  const signedDraft = { message: 'Plan a weekend itinerary' };
  const pricing = await request(owner, 'POST', draftPath, 200, {
    message: 'How much can I afford?', lat: 60, lng: 60,
    weeklyBudgetMinor: '2000', totalSpentMinor: '925', budgetRemainingMinor: '1075', useLocalModel: true,
  }, { 'X-Escapade-Subject': users[0].id });
  assert.equal(pricing.provider, 'mock');
  assert.match(pricing.plan, /\$10\.75 left/);
  await request(owner, 'POST', draftPath, 400, {
    message: 'Recommend an event', budgetRemainingMinor: 10.75,
  }, { 'X-Escapade-Subject': users[0].id });
  assert.match(pricing.plan, /Fits your budget:\*\*[\s\S]*money exact\*\* — \$10\.75/);
  assert.doesNotMatch(pricing.plan, /money high range|money foreign/);
  const freeEvents = await request(owner, 'POST', draftPath, 200, {
    message: 'What free events are happening this weekend?', lat: 60, lng: 60,
  });
  assert.equal(freeEvents.intent, 'free_events');
  assert.match(freeEvents.plan, /no admission/);
  assert.doesNotMatch(freeEvents.plan, /money exact|money foreign|money high range/);

  await request(owner, 'POST', draftPath, 400, { ...signedDraft, conversationHistory: [{ role: 'system', content: 'fixture' }] });
  await request(owner, 'POST', draftPath, 400, { message: 'x'.repeat(2001) });
  await request(owner, 'POST', draftPath, 413, { ...signedDraft, extra: 'x'.repeat(256 * 1024) });
  assert.deepEqual(await request(other, 'POST', draftPath, 403, signedDraft, { 'X-Escapade-Subject': users[0].id }), { code: 'session_changed' });
  assert.deepEqual(await request('', 'POST', draftPath, 403, signedDraft, { 'X-Escapade-Subject': users[0].id }), { code: 'session_changed' });
  assert.deepEqual(await request(owner, 'POST', draftPath, 403, { message: 'Hello' }, { 'X-Escapade-Subject': '' }),
    { code: 'session_changed' });
  await request('', 'POST', draftPath, 200, signedDraft, { 'X-Escapade-Subject': '' });
  await request(owner, 'POST', draftPath, 400, { message: 'Plan an itinerary', lat: 91 });
  await request(owner, 'POST', draftPath, 400, { message: 'Find catalog listings', lat: 42 });
  await request(owner, 'POST', draftPath, 400, { message: 'Find catalog listings', lng: -83 });
  const defaultRegionPlan = await request(owner, 'POST', draftPath, 200, { message: 'Suggest some ideas' });
  assert.doesNotMatch(defaultRegionPlan.plan, /real events|near you|sync events/i);
  for (const [lat, lng, eventId] of [[0, 0, 'zero-coordinates'], [10, 179.9, 'date-line']]) {
    const geographicDraft = await request(owner, 'POST', draftPath, 200, {
      message: 'Plan an art itinerary', lat, lng, budgetRemainingMinor: '10000',
    });
    assert.deepEqual(geographicDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-' + eventId]);
  }
  await request(other, 'POST', draftPath, 404, planning);
  const boundedDraft = await request(owner, 'POST', draftPath, 200, { ...planning, lat: 20, lng: 20 });
  assert.deepEqual(boundedDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-within-budget-window']);
  const travelDraft = await request(owner, 'POST', draftPath, 200, { ...planning, lat: 50, lng: 10 });
  assert.deepEqual(travelDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-travel-first', 'http-itinerary-travel-second']);
  const walking = { ...preferences, travelMode: 'walk' };
  await request(owner, 'PUT', preferencesPath, 200, walking, ownerSubject);
  const walkingDraft = await request(owner, 'POST', draftPath, 200, { ...planning, lat: 50, lng: 10 });
  assert.deepEqual(walkingDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-travel-first']);
  assert.match(walkingDraft.plan, /straight-line estimates \(Walking\)/);
  assert.equal((await request(owner, 'POST', '/api/v1/planner/itineraries', 409, {
    budgetId: travelDraft.approvalBudgetId, operationId: travelDraft.approvalId, items: travelDraft.itinerary.items,
  }, ownerBinding)).code, 'itinerary_stale');
  await request(owner, 'PUT', preferencesPath, 200, preferences, ownerSubject);
  try {
    await fixtureDb.externalEvent.update({ where: { id: 'http-itinerary-travel-second' }, data: { lng: 10.3 } });
    assert.equal((await request(owner, 'POST', '/api/v1/planner/itineraries', 409, {
      budgetId: travelDraft.approvalBudgetId, operationId: travelDraft.approvalId, items: travelDraft.itinerary.items,
    }, ownerBinding)).code, 'itinerary_stale');
  } finally {
    await fixtureDb.$disconnect();
  }
  let travelAnchorId;
  let privateVenueId;
  let manualVenueSlotId;
  const nextVenueId = crypto.randomUUID();
  try {
    await fixtureDb.externalEvent.update({ where: { id: 'http-itinerary-travel-second' }, data: { lng: 10.01 } });
    const account = await fixtureDb.user.findUniqueOrThrow({ where: { authUserId: users[0].id } });
    const activityPath = '/api/v1/activities';
    const privateVenue = { operationId: crypto.randomUUID(), title: 'Travel fixture anchor',
      category: 'Fixture', costMinor: '0', lat: 50, lng: 10.3 };
    await request(owner, 'POST', activityPath, 400, { ...privateVenue, lng: null });
    const savedVenue = (await request(owner, 'POST', activityPath, 201, privateVenue)).activity;
    privateVenueId = savedVenue.id;
    assert.equal(savedVenue.lng, 10.3);
    assert.equal((await request(owner, 'POST', activityPath, 200, privateVenue)).activity.id, privateVenueId);
    await request(owner, 'POST', activityPath, 409, { ...privateVenue, lng: 11 });
    assert.ok(!(await request(other, 'GET', activityPath, 200)).activities.some(row => row.id === privateVenueId));
    const anchor = { customActivityId: privateVenueId, operationId: crypto.randomUUID(), title: privateVenue.title,
      startsAt: new Date(hour - 30 * 60_000).toISOString(), endsAt: new Date(hour - 5 * 60_000).toISOString(), timeZone: 'UTC' };
    await request(other, 'POST', '/api/v1/planner/slots', 404, anchor);
    travelAnchorId = (await request(owner, 'POST', '/api/v1/planner/slots', 201, anchor, ownerBinding)).slot.id;
    assert.equal((await request(owner, 'POST', '/api/v1/planner/slots', 200, anchor, ownerBinding)).slot.id, travelAnchorId);
    const anchoredDraft = await request(owner, 'POST', draftPath, 200, { ...planning, lat: 50, lng: 10 });
    assert.deepEqual(anchoredDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-travel-too-far']);
    const travelListing = catalogEvent('travel first', hour, 10);
    assert.equal((await request(owner, 'POST', '/api/v1/planner/slots', 409, {
      catalogEventId: travelListing.id, title: travelListing.title, startsAt: travelListing.startDateTime.toISOString(),
      endsAt: travelListing.endDateTime.toISOString(), timeZone: 'UTC', operationId: crypto.randomUUID(),
    }, ownerBinding)).code, 'slot_travel_conflict');
    assert.equal((await request(owner, 'POST', '/api/v1/planner/itineraries', 409, {
      budgetId: travelDraft.approvalBudgetId, operationId: travelDraft.approvalId, items: travelDraft.itinerary.items,
    }, ownerBinding)).code, 'itinerary_stale');
    await fixtureDb.plannerSlot.create({ data: {
      id: nextVenueId, userId: account.id, title: 'Later venue fixture', operationId: crypto.randomUUID(),
      catalogEventId: 'http-itinerary-travel-first',
      startsAt: new Date(hour + 45 * 60_000), endsAt: new Date(hour + 55 * 60_000), timeZone: 'UTC',
      commitments: { create: {
        id: 'itinerary_' + nextVenueId + '_http-itinerary-travel-first', periodId: created.budget.id, amountMinor: 0,
      } },
    } });
    const proposed = {
      operationId: crypto.randomUUID(), expectedRevision: 0, title: 'Travel fixture anchor', timeZone: 'UTC',
      startsAt: new Date(hour + 20 * 60_000).toISOString(), endsAt: new Date(hour + 40 * 60_000).toISOString(),
    };
    const anchorPath = '/api/v1/planner/slots/' + travelAnchorId;
    assert.equal((await request(owner, 'POST', '/api/v1/planner/slots', 409, {
      ...anchor, startsAt: proposed.startsAt, endsAt: proposed.endsAt, operationId: crypto.randomUUID(),
    }, ownerBinding)).code, 'slot_travel_conflict');
    const manual = {
      timeZone: 'UTC', title: 'Manual venue fixture', operationId: crypto.randomUUID(), lat: 50, lng: 10.3,
      startsAt: proposed.startsAt, endsAt: proposed.endsAt,
    };
    await request(owner, 'POST', '/api/v1/planner/slots', 400, { ...manual, lng: null }, ownerBinding);
    await request(owner, 'POST', '/api/v1/planner/slots', 400, { ...manual, customActivityId: privateVenueId }, ownerBinding);
    assert.equal((await request(owner, 'POST', '/api/v1/planner/slots', 409, manual, ownerBinding)).code, 'slot_travel_conflict');
    assert.equal((await request(owner, 'PATCH', anchorPath, 409, proposed, ownerBinding)).code, 'slot_travel_conflict');
    assert.equal((await fixtureDb.plannerSlot.findUniqueOrThrow({ where: { id: travelAnchorId } })).revision, 0);
    const allowed = { ...proposed, startsAt: new Date(hour - 35 * 60_000).toISOString(),
      endsAt: new Date(hour - 10 * 60_000).toISOString() };
    assert.equal((await request(owner, 'PATCH', anchorPath, 200, allowed, ownerBinding)).slot.revision, 1);
    const safeManual = { ...manual, lng: 10.01, startsAt: new Date(hour + 70 * 60_000).toISOString(),
      endsAt: new Date(hour + 80 * 60_000).toISOString() };
    await request(owner, 'PUT', preferencesPath, 200, walking, ownerSubject);
    assert.equal((await request(owner, 'POST', '/api/v1/planner/slots', 409, safeManual, ownerBinding)).code, 'slot_travel_conflict');
    await request(owner, 'PUT', preferencesPath, 200, preferences, ownerSubject);
    const savedManual = (await request(owner, 'POST', '/api/v1/planner/slots', 201, safeManual, ownerBinding)).slot;
    manualVenueSlotId = savedManual.id;
    assert.deepEqual([savedManual.lat, savedManual.lng], [50, 10.01]);
    assert.equal((await request(owner, 'POST', '/api/v1/planner/slots', 200, safeManual, ownerBinding)).slot.id, manualVenueSlotId);
    assert.equal((await request(owner, 'POST', '/api/v1/planner/slots', 409, { ...safeManual, lng: 10 }, ownerBinding)).code, 'slot_key_conflict');
    const editManual = { ...proposed, operationId: crypto.randomUUID(), title: safeManual.title,
      startsAt: new Date(hour - 45 * 60_000).toISOString(), endsAt: new Date(hour - 40 * 60_000).toISOString() };
    assert.equal((await request(owner, 'PATCH', '/api/v1/planner/slots/' + manualVenueSlotId, 409, editManual, ownerBinding)).code,
      'slot_travel_conflict');
  } finally {
    const slots = [travelAnchorId, nextVenueId, manualVenueSlotId].filter(Boolean);
    await fixtureDb.budgetCommitment.deleteMany({ where: { plannerSlotId: { in: slots } } });
    await fixtureDb.plannerSlot.deleteMany({ where: { id: { in: slots } } });
    if (privateVenueId) await fixtureDb.activity.delete({ where: { id: privateVenueId } });
    await fixtureDb.$disconnect();
  }
  const availableDraft = await request(owner, 'POST', draftPath, 200, { ...planning, lat: 30, lng: 30 });
  assert.deepEqual(availableDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-within-availability-window']);
  const pricedDraft = await request(owner, 'POST', draftPath, 200, {
    message: 'Plan an art itinerary', lat: 35, lng: 35, budgetRemainingMinor: '1000',
  });
  assert.deepEqual(pricedDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-within-price-limit']);
  assert.equal(pricedDraft.itinerary.totalMinor, '1000');
  const conflictDraft = await request(owner, 'POST', draftPath, 200, { ...planning, lat: 40, lng: 40, occupied: [
    { startsAt: new Date(hour).toISOString(), endsAt: new Date(hour + 30 * 60_000).toISOString() },
    { startsAt: 'invalid', endsAt: 'invalid' },
  ] });
  assert.deepEqual(conflictDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-after-occupied-time']);
  const draft = await request(owner, 'POST', draftPath, 200, planning, { 'X-Escapade-Subject': users[0].id });
  assert.equal(draft.provider, 'deterministic');
  assert.equal(draft.approvalBudgetId, created.budget.id);
  assert.deepEqual(draft.itinerary.items.map(item => item.eventId), ['http-itinerary-available']);
  assert.equal(draft.itinerary.totalMinor, '725');
  const capped = await request(owner, 'POST', draftPath, 200, { ...planning, message: 'Plan an art itinerary with $7.24' });
  assert.ok(BigInt(capped.itinerary.totalMinor) <= 724n);
  assert.ok(capped.itinerary.items.every(item => item.eventId !== 'http-itinerary-available'));
  const archiveDraft = await request(owner, 'POST', draftPath, 200, { ...planning, message: 'Plan a rare archive itinerary' });
  assert.deepEqual(archiveDraft.itinerary.items.map(item => item.eventId), ['http-itinerary-available']);
  await request(owner, 'PUT', memoryPath, 200, { allowed: true });
  await request(owner, 'POST', memoryPath, 201, interest);
  const personalized = await request(owner, 'POST', draftPath, 200, planning);
  assert.deepEqual(personalized.itinerary.items.map(item => item.eventId), ['http-itinerary-printmaking']);
  const otherDraft = await request(other, 'POST', draftPath, 200, { ...planning, budgetId: otherBudget.budget.id });
  assert.equal(otherDraft.itinerary.items[0].eventId, 'http-itinerary-available');
  await request(owner, 'PUT', memoryPath, 200, { allowed: false });
  const revoked = await request(owner, 'POST', draftPath, 200, planning);
  assert.deepEqual(revoked.itinerary.items, draft.itinerary.items);
  const approvalPath = '/api/v1/planner/itineraries';
  const approval = { budgetId: draft.approvalBudgetId, operationId: draft.approvalId, items: draft.itinerary.items };
  await request(owner, 'POST', approvalPath, 413, { ...approval, padding: 'x'.repeat(16 * 1024) });
  assert.equal((await request(owner, 'GET', path + '/summary', 200)).budget.outstandingMinor, '0');
  assert.equal((await request(owner, 'POST', approvalPath, 409, {
    ...approval, operationId: crypto.randomUUID(),
  })).code, 'itinerary_draft_unavailable');
  assert.equal((await request(owner, 'POST', approvalPath, 409, {
    ...approval, items: [{ ...approval.items[0], amountMinor: '1' }],
  })).code, 'itinerary_draft_unavailable');
  await request(owner, 'POST', approvalPath, 403, approval, { 'X-Escapade-Subject': users[1].id });
  await request(other, 'POST', approvalPath, 409, { ...approval, budgetId: otherBudget.budget.id });
  await request(other, 'POST', approvalPath, 404, approval);
  await request(owner, 'PUT', availabilityPath, 200, {
    timeZone: 'UTC', windows: [{ ...availability.windows[0], dayOfWeek: (start.getUTCDay() + 1) % 7 }],
  }, ownerSubject);
  await request(owner, 'POST', approvalPath, 409, approval);
  assert.equal((await request(owner, 'GET', path + '/summary', 200)).budget.outstandingMinor, '0');
  await request(owner, 'PUT', availabilityPath, 200, availability, ownerSubject);
  try {
    await fixtureDb.externalEvent.update({
      where: { id: 'http-itinerary-available' }, data: { sourceCheckedAt: new Date(Date.now() - 2 * 86_400_000) },
    });
    assert.equal((await request(owner, 'POST', approvalPath, 409, approval)).code, 'itinerary_stale');
    assert.equal((await request(owner, 'GET', path + '/summary', 200)).budget.outstandingMinor, '0');
    await fixtureDb.externalEvent.update({
      where: { id: 'http-itinerary-available' }, data: { sourceCheckedAt: new Date() },
    });
  } finally {
    await fixtureDb.$disconnect();
  }
  await request(owner, 'POST', approvalPath, 201, approval);
  await request(owner, 'POST', approvalPath, 200, approval);
  const itinerarySummary = (await request(owner, 'GET', path + '/summary', 200)).budget;
  assert.equal(itinerarySummary.outstandingMinor, '725');
  assert.equal(itinerarySummary.remainingMinor, '8076');
  const approvedRange = new URLSearchParams({
    from: start.toISOString(), to: new Date(hour + hourMs).toISOString(),
  });
  const approvedPath = '/api/v1/planner/slots?' + approvedRange;
  const approvedSlots = (await request(await signIn(users[0]), 'GET', approvedPath, 200)).slots;
  assert.deepEqual(approvedSlots.map(slot => slot.title), ['Synthetic art itinerary available']);
  assert.deepEqual(approvedSlots.map(slot => slot.catalogEventId), ['http-itinerary-available']);
  assert.equal((await request(other, 'GET', approvedPath, 200)).slots.length, 0);
  const calendarRange = new URLSearchParams({ from: budget.startsAt, to: budget.endsAt });
  const calendarPath = '/api/v1/planner/calendar?' + calendarRange;
  await request('', 'GET', calendarPath, 401);
  await request(other, 'GET', calendarPath, 404);
  await request(other, 'GET', calendarPath, 403, undefined, { 'X-Escapade-Subject': users[0].id });
  const calendarResponse = await fetch(origin + calendarPath, {
    headers: { Cookie: owner }, signal: AbortSignal.timeout(15000),
  });
  assert.equal(calendarResponse.status, 200);
  assert.match(calendarResponse.headers.get('content-type'), /^text\/calendar/);
  assert.match(calendarResponse.headers.get('content-disposition'), /^attachment;/);
  assert.equal(calendarResponse.headers.get('cache-control'), 'private, no-store');
  const calendar = await calendarResponse.text();
  assert.match(calendar, /SUMMARY:Private activity\r\n/);
  assert.match(calendar, /SUMMARY:Synthetic art itinerary available\r\n/);
  assert.doesNotMatch(calendar, /Fixture-only private reflection|\r\n(?:DESCRIPTION|X-BUDGET):|http-slot|Synthetic art itinerary unavailable/);
  const busyCalendarPath = calendarPath + '&mode=busy';
  await request(other, 'GET', busyCalendarPath, 404);
  await request(owner, 'GET', calendarPath + '&mode=unknown', 400);
  await request(owner, 'GET', calendarPath + '&reminderMinutes=5', 400);
  await request(owner, 'GET', calendarPath + '&reminderMinutes=15&reminderMinutes=30', 400);
  await request(owner, 'GET', busyCalendarPath + '&reminderMinutes=15', 400);
  const reminderResponse = await fetch(origin + calendarPath + '&reminderMinutes=15', {
    headers: { Cookie: owner }, signal: AbortSignal.timeout(15000),
  });
  assert.equal(reminderResponse.status, 200);
  assert.match(reminderResponse.headers.get('content-disposition'), /escapade-planner-reminders\.ics/);
  const reminderCalendar = await reminderResponse.text();
  assert.match(reminderCalendar, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\nDESCRIPTION:Escapade activity reminder\r\nEND:VALARM/);
  assert.match(reminderCalendar, /SUMMARY:Synthetic art itinerary available\r\nCLASS:PRIVATE\r\nBEGIN:VALARM/);
  const busyCalendarResponse = await fetch(origin + busyCalendarPath, {
    headers: { Cookie: owner }, signal: AbortSignal.timeout(15000),
  });
  assert.equal(busyCalendarResponse.status, 200);
  assert.equal(busyCalendarResponse.headers.get('cache-control'), 'private, no-store');
  assert.match(busyCalendarResponse.headers.get('content-disposition'), /escapade-busy-times\.ics/);
  const busyCalendar = await busyCalendarResponse.text();
  assert.match(busyCalendar, /SUMMARY:Busy\r\n/);
  assert.doesNotMatch(busyCalendar, /Private activity|Synthetic art itinerary|Fixture-only private reflection|http-slot/);
  const originalUIDs = new Set(calendar.match(/^UID:.+$/gm));
  assert.ok(busyCalendar.match(/^UID:.+$/gm).every(id => !originalUIDs.has(id)));
  const reflectionExport = '/api/v1/planner/reflections/export?' + calendarRange;
  await request('', 'GET', reflectionExport, 401);
  await request(owner, 'GET', reflectionExport, 403);
  await request(other, 'GET', reflectionExport, 403, undefined, ownerSubject);
  assert.deepEqual(await request(other, 'GET', reflectionExport, 200, undefined, { 'X-Escapade-Subject': users[1].id }),
    { version: 1, reflections: [] });
  const privateExport = await fetch(origin + reflectionExport, { headers: { Cookie: owner, ...ownerSubject } });
  assert.equal(privateExport.status, 200);
  assert.equal(privateExport.headers.get('cache-control'), 'private, no-store');
  assert.match(privateExport.headers.get('content-disposition'), /^attachment;/);
  const { reflections } = await privateExport.json();
  assert.equal(reflections.length, 1);
  assert.deepEqual(Object.keys(reflections[0]).sort(), ['completedAt', 'endsAt', 'reflection', 'startsAt', 'timeZone', 'title']);
  assert.equal(reflections[0].reflection, 'Fixture-only private reflection');
  const accountExport = '/api/v1/account/export';
  await request('', 'GET', accountExport, 401);
  await request(other, 'GET', accountExport, 403, undefined, ownerSubject);
  const accountResponse = await fetch(origin + accountExport, { headers: { Cookie: owner, ...ownerSubject } });
  assert.equal(accountResponse.status, 200);
  assert.equal(accountResponse.headers.get('cache-control'), 'private, no-store');
  assert.match(accountResponse.headers.get('content-disposition'), /^attachment;/);
  const archive = await accountResponse.json();
  assert.equal(archive.profile.email, users[0].email);
  const archivedDraft = archive.itineraryDrafts.find(row =>
    row.budgetId === approval.budgetId && row.items.some(item => item.eventId === 'http-itinerary-available'));
  assert.ok(archivedDraft);
  assert.deepEqual(Object.keys(archivedDraft).sort(), ['budgetId', 'expiresAt', 'items']);
  assert.deepEqual(archivedDraft.items, approval.items.map(({ eventId, title, startsAt, endsAt, amountMinor }) =>
    ({ eventId, title, startsAt, endsAt, amountMinor })));
  assert.ok(Date.parse(archivedDraft.expiresAt) > 0);
  assert.ok(!JSON.stringify(archive.itineraryDrafts).includes(approval.operationId));
  assert.equal(archive.slots.find(row => row.id === scheduled.id).reflection, 'Fixture-only private reflection');
  assert.equal(archive.slots.find(row => row.id === approvedSlots[0].id).catalogEventId, 'http-itinerary-available');
  assert.equal(archive.budgets.find(row => row.id === created.budget.id).limitMinor, '10000');
  assert.equal(archive.expenses.find(row => row.commitmentId === linked.commitment.id).amountMinor, '1199');
  assert.doesNotMatch(JSON.stringify(archive), /"authUserId"|"tokenHash"|"operationId"|"privatePlanningGroupAllowed"|"adultEligibilityVerified"/);
  const otherArchive = await request(other, 'GET', accountExport, 200, undefined, { 'X-Escapade-Subject': users[1].id });
  assert.equal(otherArchive.profile.email, users[1].email);
  assert.equal(otherArchive.slots.length, 0);
  assert.equal(otherArchive.itineraryDrafts.length, 1);
  assert.equal(otherArchive.itineraryDrafts[0].budgetId, otherBudget.budget.id);
  try {
    const activeDraft = await fixtureDb.itineraryDraft.findUniqueOrThrow({ where: { id: approval.operationId } });
    const expiredDraft = await fixtureDb.itineraryDraft.create({ data: {
      userId: activeDraft.userId, budgetId: activeDraft.budgetId, items: activeDraft.items, expiresAt: new Date(0),
    } });
    for (const args of [[], ['--apply']]) {
      const cleanup = spawn(process.execPath, ['scripts/cleanup-planner-memory.mjs', '--itinerary-drafts', ...args], {
        env, stdio: 'inherit', windowsHide: true,
      });
      assert.deepEqual(await once(cleanup, 'exit'), [0, null]);
      const expired = await fixtureDb.itineraryDraft.findUnique({ where: { id: expiredDraft.id } });
      assert.equal(Boolean(expired), args.length === 0);
      assert.ok(await fixtureDb.itineraryDraft.findUnique({ where: { id: activeDraft.id } }));
      assert.ok(await fixtureDb.itineraryDraft.findUnique({ where: { id: otherDraft.approvalId } }));
    }
  } finally {
    await fixtureDb.$disconnect();
  }
  assert.ok(otherArchive.budgets.every(row => row.id !== created.budget.id));
  const exportOwner = await fixtureDb.user.findUniqueOrThrow({ where: { authUserId: users[0].id }, select: { id: true } });
  const reservationPath = '/api/v1/reservations';
  const inventory = await fixtureDb.marketplaceInventory.create({
    data: { active: true, capacity: 1, currency: 'JPY', unitPriceMinor: 9007199254740993n },
  });
  const holdRequest = { inventoryId: inventory.id, operationId: crypto.randomUUID(), quantity: 1 };
  await request(owner, 'POST', reservationPath, 404, holdRequest, ownerSubject);
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { marketplaceReservationAllowed: true } });
  const profile = (await request(owner, 'PATCH', '/api/user/profile', 200, { name: 'Fixture owner', adultEligibilityVerified: true })).profile;
  assert.ok(!('adultEligibilityVerified' in profile));
  await request(owner, 'POST', reservationPath, 404, holdRequest, ownerSubject);
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { marketplaceReservationAllowed: true, adultEligibilityVerified: true } });
  await request(owner, 'PATCH', '/api/user/profile', 413, oversizedJsonBody(4096));
  await request(owner, 'POST', reservationPath, 413, oversizedJsonBody(4096), ownerSubject);
  const { hold } = await request(owner, 'POST', reservationPath, 201, holdRequest, ownerSubject);
  assert.equal(hold.quoteTotalMinor, '9007199254740993');
  const readReservations = async (cookie, subject, suffix = '') =>
    request(cookie, 'GET', reservationPath + suffix, 200, undefined, subject);
  const heldPage = await readReservations(owner, ownerSubject);
  assert.deepEqual(heldPage.reservations.map(row => [row.id, row.inventoryId, row.status, row.quoteTotalMinor]),
    [[hold.id, inventory.id, 'held', '9007199254740993']]);
  assert.ok(!('userId' in heldPage.reservations[0]) && !('operationId' in heldPage.reservations[0]));
  assert.deepEqual(await readReservations(other, { 'X-Escapade-Subject': users[1].id }),
    { reservations: [], nextCursor: null, canHold: false });
  assert.deepEqual(await readReservations(owner, ownerSubject, '?after=' + hold.id), { reservations: [], nextCursor: null, canHold: true });
  assert.deepEqual(await request(owner, 'POST', reservationPath, 200, holdRequest, ownerSubject), { hold });
  const confirmation = { inventoryId: inventory.id, holdId: hold.id, confirmed: true,
    quote: { currency: 'JPY', totalMinor: hold.quoteTotalMinor } };
  const inventoryOperationsPath = '/api/v1/operations/inventory';
  const inventoryDetailPath = inventoryOperationsPath + '?id=' + inventory.id;
  const [inventoryOperator, groupOnlyOperator] = await Promise.all(reviewOperators.map(signIn));
  const inventoryOperatorSubject = { 'X-Escapade-Subject': reviewOperators[0].id };
  await request('', 'GET', inventoryDetailPath, 401);
  await request(owner, 'GET', inventoryDetailPath, 404, undefined, ownerSubject);
  await request(groupOnlyOperator, 'GET', inventoryDetailPath, 404, undefined, { 'X-Escapade-Subject': reviewOperators[1].id });
  await request(owner, 'GET', inventoryDetailPath, 403, undefined, inventoryOperatorSubject);
  const deniedInventoryPage = await fetch(origin + '/operations/inventory', {
    headers: { Cookie: groupOnlyOperator }, signal: AbortSignal.timeout(15000),
  });
  assert.match(deniedInventoryPage.headers.get('cache-control'), /no-store/);
  assert.match(await deniedInventoryPage.text(), /This page could not be found/);
  const initialInventory = (await request(inventoryOperator, 'GET', inventoryDetailPath, 200, undefined, inventoryOperatorSubject)).inventory;
  assert.deepEqual([initialInventory.active, initialInventory.revision, initialInventory.unitPriceMinor], [true, 0, hold.quoteTotalMinor]);
  const draftInventory = { operationId: crypto.randomUUID(), capacity: 2, currency: 'JPY',
    unitPriceMinor: '9007199254740993', confirmed: true };
  await request(owner, 'POST', inventoryOperationsPath, 404, draftInventory, ownerSubject);
  await request(inventoryOperator, 'POST', inventoryOperationsPath, 400, { ...draftInventory, active: true }, inventoryOperatorSubject);
  await request(inventoryOperator, 'POST', inventoryOperationsPath, 400, { ...draftInventory, unitPriceMinor: '9223372036854775808' }, inventoryOperatorSubject);
  const { inventory: provisioned } = await request(inventoryOperator, 'POST', inventoryOperationsPath, 201, draftInventory, inventoryOperatorSubject);
  assert.deepEqual([provisioned.active, provisioned.revision, provisioned.capacity, provisioned.unitPriceMinor],
    [false, 0, 2, draftInventory.unitPriceMinor]);
  assert.deepEqual(await request(inventoryOperator, 'POST', inventoryOperationsPath, 200, draftInventory, inventoryOperatorSubject),
    { inventory: provisioned });
  await request(inventoryOperator, 'POST', inventoryOperationsPath, 409, { ...draftInventory, capacity: 3 }, inventoryOperatorSubject);
  assert.equal((await fixtureDb.marketplaceInventory.findUniqueOrThrow({ where: { id: provisioned.id } })).createdBySubject, reviewOperators[0].id);
  await request(owner, 'POST', reservationPath, 404, { ...holdRequest, inventoryId: provisioned.id }, ownerSubject);
  const pauseInventory = { inventoryId: inventory.id, operationId: crypto.randomUUID(),
    active: false, expectedRevision: initialInventory.revision, confirmed: true };
  await request(inventoryOperator, 'PATCH', inventoryOperationsPath, 400, { ...pauseInventory, confirmed: false }, inventoryOperatorSubject);
  await Promise.all([1, 2].map(() => request(inventoryOperator, 'PATCH', inventoryOperationsPath, 204, pauseInventory, inventoryOperatorSubject)));
  assert.equal((await readReservations(owner, ownerSubject)).reservations[0].status, 'paused');
  assert.equal((await request(owner, 'POST', reservationPath, 409, holdRequest, ownerSubject)).code, 'hold_inventory_paused');
  assert.equal((await request(owner, 'PUT', reservationPath, 409, confirmation, ownerSubject)).code, 'reservation_inventory_paused');
  await request(owner, 'POST', reservationPath, 404, { ...holdRequest, operationId: crypto.randomUUID() }, ownerSubject);
  const resumeInventory = { ...pauseInventory, active: true, operationId: crypto.randomUUID() };
  await request(inventoryOperator, 'PATCH', inventoryOperationsPath, 409, resumeInventory, inventoryOperatorSubject);
  await request(inventoryOperator, 'PATCH', inventoryOperationsPath, 204, { ...resumeInventory, expectedRevision: 1 }, inventoryOperatorSubject);
  await request(inventoryOperator, 'PATCH', inventoryOperationsPath, 204, pauseInventory, inventoryOperatorSubject);
  const reopened = (await request(inventoryOperator, 'GET', inventoryDetailPath, 200, undefined, inventoryOperatorSubject)).inventory;
  assert.deepEqual([reopened.active, reopened.revision], [true, 2]);
  const inventoryAudit = await fixtureDb.marketplaceInventoryStateChange.findMany({
    where: { inventoryId: inventory.id }, orderBy: { expectedRevision: 'asc' },
  });
  assert.deepEqual(inventoryAudit.map(row => [row.operatorSubject, row.active]), [
    [reviewOperators[0].id, false], [reviewOperators[0].id, true],
  ]);
  const applicationPath = '/api/v1/merchant/application';
  const merchantReviewPath = '/api/v1/operations/merchant-applications';
  const merchantRequest = { businessName: 'Synthetic Merchant', confirmed: true };
  const otherMerchantSubject = { 'X-Escapade-Subject': users[1].id };
  await request('', 'POST', applicationPath, 401, merchantRequest);
  await request(other, 'POST', applicationPath, 403, merchantRequest, ownerSubject);
  await request(owner, 'POST', applicationPath, 400, { ...merchantRequest, confirmed: false }, ownerSubject);
  const applications = await Promise.all([1, 2].map(async () => {
    const response = await fetch(origin + applicationPath, {
      method: 'POST', headers: { ...ownerSubject, Cookie: owner, 'Content-Type': 'application/json' },
      body: JSON.stringify(merchantRequest), signal: AbortSignal.timeout(15000),
    });
    return { status: response.status, application: (await response.json()).application };
  }));
  assert.deepEqual(applications.map(result => result.status).sort(), [200, 201]);
  const [merchant] = applications.map(result => result.application);
  assert.equal(applications[1].application.id, merchant.id);
  await request(owner, 'POST', applicationPath, 409, { ...merchantRequest, businessName: 'Other name' }, ownerSubject);
  assert.deepEqual(await request(other, 'GET', applicationPath, 200, undefined, otherMerchantSubject), { application: null });
  await request(owner, 'GET', merchantReviewPath, 404, undefined, ownerSubject);
  const selfApplication = (await request(inventoryOperator, 'POST', applicationPath, 201,
    { ...merchantRequest, businessName: 'Reviewer fixture' }, inventoryOperatorSubject)).application;
  const queuePage = await request(inventoryOperator, 'GET', merchantReviewPath, 200, undefined, inventoryOperatorSubject);
  assert.deepEqual(queuePage.applications, [merchant]);
  const merchantApproval = { id: merchant.id, status: 'APPROVED', confirmed: true };
  await request(inventoryOperator, 'PATCH', merchantReviewPath, 404, { ...merchantApproval, id: selfApplication.id }, inventoryOperatorSubject);
  await request(inventoryOperator, 'PATCH', merchantReviewPath, 204, merchantApproval, inventoryOperatorSubject);
  await request(inventoryOperator, 'PATCH', merchantReviewPath, 204, merchantApproval, inventoryOperatorSubject);
  await request(inventoryOperator, 'PATCH', merchantReviewPath, 409, { ...merchantApproval, status: 'DECLINED' }, inventoryOperatorSubject);
  const approvedMerchant = (await request(owner, 'GET', applicationPath, 200, undefined, ownerSubject)).application;
  assert.equal(approvedMerchant.status, 'APPROVED');
  assert.ok(!('reviewedBySubject' in approvedMerchant));
  assert.deepEqual((await request(owner, 'GET', accountExport, 200, undefined, ownerSubject)).profile.merchantApplication, approvedMerchant);
  const merchantDraftPath = '/api/v1/merchant/listing-drafts';
  const listingDraft = { operationId: crypto.randomUUID(), title: 'Synthetic merchant draft', description: 'Private listing description', referralUrl: 'https://merchant.example/weekend' };
  await request(inventoryOperator, 'POST', merchantDraftPath, 404, listingDraft, inventoryOperatorSubject);
  await request(owner, 'POST', merchantDraftPath, 400, { ...listingDraft, title: ' ' }, ownerSubject);
  for (const referralUrl of ['http://merchant.example/', 'https://merchant.example.evil.example/',
    'https://merchant.example/?tracking=1', 'https://merchant.example/#fragment',
    'https://user@merchant.example/', 'https://merchant.example:8443/', 'javascript:alert(1)']) {
    await request(owner, 'POST', merchantDraftPath, 400, { ...listingDraft, referralUrl }, ownerSubject);
  }
  const { draft: merchantListing } = await request(owner, 'POST', merchantDraftPath, 201, listingDraft, ownerSubject);
  assert.deepEqual(await request(owner, 'POST', merchantDraftPath, 200, listingDraft, ownerSubject), { draft: merchantListing });
  await request(owner, 'POST', merchantDraftPath, 409, { ...listingDraft, title: 'Different title' }, ownerSubject);
  assert.deepEqual(await request(other, 'GET', merchantDraftPath, 200, undefined, otherMerchantSubject), { drafts: [], nextCursor: null });
  assert.deepEqual((await request(owner, 'GET', accountExport, 200, undefined, ownerSubject)).merchantListingDrafts, [merchantListing]);
  assert.deepEqual((await request(other, 'GET', accountExport, 200, undefined, otherMerchantSubject)).merchantListingDrafts, []);
  const cohortListingPath = '/api/v1/merchant/listings';
  const readCohortListings = () => request(other, 'GET', cohortListingPath, 200, undefined, otherMerchantSubject);
  const publishListing = { action: 'publication', id: merchantListing.id, revision: 0, version: 0, published: true, confirmed: true };
  await request(owner, 'GET', cohortListingPath, 404, undefined, ownerSubject);
  assert.deepEqual(await readCohortListings(), { listings: [], nextCursor: null });
  await request(owner, 'PATCH', merchantDraftPath, 409, publishListing, ownerSubject);
  const listingSubmission = { action: 'submit', id: merchantListing.id, expectedRevision: 0, confirmed: true };
  await request(other, 'PATCH', merchantDraftPath, 404, listingSubmission, otherMerchantSubject);
  await request(owner, 'PATCH', merchantDraftPath, 400, { ...listingSubmission, confirmed: false }, ownerSubject);
  const { draft: submittedListing } = await request(owner, 'PATCH', merchantDraftPath, 200, listingSubmission, ownerSubject);
  assert.equal(submittedListing.submittedRevision, 0);
  assert.deepEqual(await request(owner, 'PATCH', merchantDraftPath, 200, listingSubmission, ownerSubject), { draft: submittedListing });
  const listingReviewPath = '/api/v1/operations/merchant-listing-reviews';
  await request(owner, 'GET', listingReviewPath, 404, undefined, ownerSubject);
  const listingReviewQueue = () => request(inventoryOperator, 'GET', listingReviewPath, 200, undefined, inventoryOperatorSubject);
  assert.deepEqual((await listingReviewQueue()).drafts, [submittedListing]);
  const listingDecision = { id: merchantListing.id, revision: 0, decision: 'APPROVED', confirmed: true };
  await request(inventoryOperator, 'PATCH', listingReviewPath, 400, { ...listingDecision, confirmed: false }, inventoryOperatorSubject);
  await request(inventoryOperator, 'PATCH', listingReviewPath, 204, listingDecision, inventoryOperatorSubject);
  await request(inventoryOperator, 'PATCH', listingReviewPath, 204, listingDecision, inventoryOperatorSubject);
  await request(inventoryOperator, 'PATCH', listingReviewPath, 409, { ...listingDecision, decision: 'DECLINED' }, inventoryOperatorSubject);
  assert.deepEqual((await listingReviewQueue()).drafts, []);
  const reviewedListing = (await request(owner, 'GET', merchantDraftPath, 200, undefined, ownerSubject)).drafts[0];
  assert.equal(reviewedListing.reviewDecision, 'APPROVED');
  assert.equal(typeof reviewedListing.reviewedAt, 'string');
  assert.equal('reviewedBySubject' in reviewedListing, false);
  await request(other, 'PATCH', merchantDraftPath, 404, publishListing, otherMerchantSubject);
  await request(owner, 'PATCH', merchantDraftPath, 400, { ...publishListing, confirmed: false }, ownerSubject);
  const { draft: publishedListing } = await request(owner, 'PATCH', merchantDraftPath, 200, publishListing, ownerSubject);
  assert.equal(publishedListing.publicationVersion, 1);
  assert.deepEqual(await request(owner, 'PATCH', merchantDraftPath, 200, publishListing, ownerSubject), { draft: publishedListing });
  const publicListing = { id: merchantListing.id, title: listingDraft.title, description: listingDraft.description, referralUrl: listingDraft.referralUrl };
  assert.deepEqual(await readCohortListings(), { listings: [publicListing], nextCursor: null });
  async function restartWithFeatureOverrides(config) {
    await stopApp();
    await startApp(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, config);
    await verifyHealth(200, 'healthy');
  }
  async function readListingDocument(cookie) {
    const response = await fetch(origin + '/merchant/listings', {
      headers: { Cookie: cookie }, signal: AbortSignal.timeout(15000),
    });
    assert.match(response.headers.get('cache-control'), /no-store/);
    return response.text();
  }
  assert.ok((await readListingDocument(other)).includes(publicListing.title), "cohort document contains the published listing");

  await restartWithFeatureOverrides({ ESCAPADE_MERCHANT_LISTINGS_ENABLED: 'false' });
  await request(other, 'GET', cohortListingPath, 404, undefined, otherMerchantSubject);
  await request(owner, 'PATCH', merchantDraftPath, 404, { ...publishListing, version: 1, published: false }, ownerSubject);
  assert.ok(!(await readListingDocument(other)).includes(publicListing.title), "paused catalog document omits the listing");
  assert.deepEqual((await request(owner, 'GET', merchantDraftPath, 200, undefined, ownerSubject)).drafts, [publishedListing]);

  await restartWithFeatureOverrides({ ESCAPADE_MERCHANT_REFERRAL_ORIGINS: '' });
  assert.deepEqual(await readCohortListings(), { listings: [{ ...publicListing, referralUrl: null }], nextCursor: null });
  const pageWithoutReferral = await readListingDocument(other);
  assert.ok(pageWithoutReferral.includes(publicListing.title), "listing remains available after referral suppression");
  assert.ok(!pageWithoutReferral.includes("merchant.example"), "catalog document omits the disabled origin");

  await restartWithFeatureOverrides();
  assert.deepEqual(await readCohortListings(), { listings: [publicListing], nextCursor: null });
  assert.ok((await readListingDocument(other)).includes(publicListing.referralUrl), "restored catalog document contains the referral");
  console.log('Verified marketplace feature shutdown, referral suppression and recovery with preserved draft state.');

  await request(owner, 'PATCH', merchantDraftPath, 200, { ...publishListing, version: 1, published: false }, ownerSubject);
  assert.deepEqual((await readCohortListings()).listings, []);
  await request(owner, 'PATCH', merchantDraftPath, 409, publishListing, ownerSubject);
  await request(owner, 'PATCH', merchantDraftPath, 200, { ...publishListing, version: 2 }, ownerSubject);
  const listingEdit = { ...listingDraft, id: merchantListing.id, expectedRevision: 0,
    operationId: crypto.randomUUID(), title: 'Edited private listing', referralUrl: null };
  await request(other, 'PATCH', merchantDraftPath, 404, listingEdit, otherMerchantSubject);
  const { draft: editedListing } = await request(owner, 'PATCH', merchantDraftPath, 200, listingEdit, ownerSubject);
  assert.equal(editedListing.title, listingEdit.title);
  assert.equal(editedListing.referralUrl, null);
  assert.equal(editedListing.revision, 1);
  assert.equal(editedListing.submittedRevision, null);
  assert.equal(editedListing.reviewDecision, null);
  assert.deepEqual((await readCohortListings()).listings, []);
  await request(inventoryOperator, 'PATCH', listingReviewPath, 409, listingDecision, inventoryOperatorSubject);
  await request(owner, 'PATCH', merchantDraftPath, 409, listingSubmission, ownerSubject);
  assert.deepEqual(await request(owner, 'PATCH', merchantDraftPath, 200, listingEdit, ownerSubject), { draft: editedListing });
  await request(owner, 'PATCH', merchantDraftPath, 409, { ...listingEdit, operationId: crypto.randomUUID() }, ownerSubject);
  assert.deepEqual(await request(owner, 'POST', merchantDraftPath, 200, listingDraft, ownerSubject), { draft: editedListing });
  await request(other, 'DELETE', merchantDraftPath, 404, { id: merchantListing.id, confirmed: true }, otherMerchantSubject);
  await request(owner, 'PATCH', merchantDraftPath, 200, { ...listingSubmission, expectedRevision: 1 }, ownerSubject);
  await request(owner, 'DELETE', merchantDraftPath, 204, { id: merchantListing.id, confirmed: true }, ownerSubject);
  await request(owner, 'DELETE', merchantDraftPath, 204, { id: merchantListing.id, confirmed: true }, ownerSubject);
  await request(owner, 'POST', merchantDraftPath, 409, listingDraft, ownerSubject);
  assert.deepEqual(await request(owner, 'GET', merchantDraftPath, 200, undefined, ownerSubject), { drafts: [], nextCursor: null });
  await request(owner, 'PATCH', merchantDraftPath, 404, listingEdit, ownerSubject);
  await request(inventoryOperator, 'PATCH', listingReviewPath, 404, { ...listingDecision, revision: 1 }, inventoryOperatorSubject);
  const withdrawnDraft = await fixtureDb.merchantListingDraft.findUniqueOrThrow({ where: { id: merchantListing.id } });
  assert.deepEqual([withdrawnDraft.title, withdrawnDraft.description, withdrawnDraft.submittedRevision], ['', '', null]);
  assert.equal((await readReservations(owner, ownerSubject)).reservations[0].status, 'held');
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { adultEligibilityVerified: false } });
  assert.equal((await readReservations(owner, ownerSubject)).canHold, false);
  await request(owner, 'PUT', reservationPath, 404, confirmation, ownerSubject);
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { adultEligibilityVerified: true } });
  await request(owner, 'PUT', reservationPath, 400, { ...confirmation, confirmed: false }, ownerSubject);
  await request(owner, 'PUT', reservationPath, 409, { ...confirmation, quote: { ...confirmation.quote, totalMinor: '1' } }, ownerSubject);
  const reservation = await request(owner, 'PUT', reservationPath, 201, confirmation, ownerSubject);
  assert.equal((await readReservations(owner, ownerSubject)).reservations[0].status, 'confirmed');
  assert.deepEqual(await request(owner, 'PUT', reservationPath, 200, confirmation, ownerSubject), reservation);
  const cancellation = { inventoryId: inventory.id, holdId: hold.id, confirmed: true, action: 'cancel' };
  await request(other, 'DELETE', reservationPath, 404, cancellation, { 'X-Escapade-Subject': users[1].id });
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { marketplaceReservationAllowed: false, adultEligibilityVerified: false } });
  await request(owner, 'DELETE', reservationPath, 204, cancellation, ownerSubject);
  assert.equal((await readReservations(owner, ownerSubject)).reservations[0].status, 'cancelled');
  const reservationArchive = await request(owner, 'GET', accountExport, 200, undefined, ownerSubject);
  const [archivedHold] = reservationArchive.reservations;
  assert.equal(reservationArchive.reservations.length, 1);
  assert.equal(archivedHold.id, hold.id);
  assert.equal(archivedHold.quoteTotalMinor, '9007199254740993');
  assert.equal(archivedHold.quoteCurrency, 'JPY');
  assert.ok(archivedHold.confirmedAt && archivedHold.cancelledAt);
  assert.ok(!('operationId' in archivedHold) && !('userId' in archivedHold));
  assert.deepEqual((await request(other, 'GET', accountExport, 200, undefined, {
    'X-Escapade-Subject': users[1].id,
  })).reservations, []);
  const pagingInventory = await fixtureDb.marketplaceInventory.create({
    data: { active: true, capacity: 1, currency: 'USD', unitPriceMinor: 100n },
  });
  try {
    const pagingOwner = await fixtureDb.user.update({
      where: { id: exportOwner.id }, data: { marketplaceReservationAllowed: true, adultEligibilityVerified: true }, select: { id: true },
    });
    const foreignOwner = await fixtureDb.user.findUniqueOrThrow({
      where: { authUserId: users[1].id }, select: { id: true },
    });
    const expiredHolds = Array.from({ length: 50 }, (_, index) => ({
      id: 'http-expired-hold-' + String(index).padStart(2, '0'),
      inventoryId: pagingInventory.id, userId: pagingOwner.id, operationId: crypto.randomUUID(),
      quantity: 1, expiresAt: new Date(0), quoteCurrency: 'USD', quoteTotalMinor: 100n,
    }));
    await fixtureDb.inventoryHold.createMany({ data: [...expiredHolds, {
      ...expiredHolds[0], id: 'http-expired-hold-foreign', userId: foreignOwner.id,
      operationId: crypto.randomUUID(),
    }] });
    const firstPage = await readReservations(owner, ownerSubject);
    assert.equal(firstPage.reservations.length, 50);
    assert.equal(firstPage.nextCursor, firstPage.reservations.at(-1).id);
    const lastPage = await readReservations(owner, ownerSubject, '?after=' + firstPage.nextCursor);
    assert.equal(lastPage.nextCursor, null);
    const rows = [...firstPage.reservations, ...lastPage.reservations];
    assert.deepEqual(rows.map(row => row.id), [hold.id, ...expiredHolds.map(row => row.id)].sort());
    assert.ok(rows.filter(row => row.inventoryId === pagingInventory.id).every(row => row.status === 'expired'));
    const foreignHistory = await readReservations(other, { 'X-Escapade-Subject': users[1].id });
    assert.deepEqual(foreignHistory.reservations.map(row => row.id), ['http-expired-hold-foreign']);

    const fresh = { inventoryId: pagingInventory.id, operationId: crypto.randomUUID(), quantity: 1 };
    const { hold: renewed } = await request(owner, 'POST', reservationPath, 201, fresh, ownerSubject);
    assert.equal((await request(owner, 'POST', reservationPath, 409, {
      ...fresh, operationId: crypto.randomUUID(),
    }, ownerSubject)).code, 'hold_capacity');
    await request(owner, 'DELETE', reservationPath, 204, {
      inventoryId: pagingInventory.id, holdId: renewed.id, action: 'release', confirmed: true,
    }, ownerSubject);
  } finally {
    await fixtureDb.marketplaceInventory.delete({ where: { id: pagingInventory.id } });
    await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { marketplaceReservationAllowed: false } });
  }
  const groupPath = '/api/v1/planning-groups';
  const groupDraft = { operationId: 'http-private-group', name: 'Synthetic private group' };
  await request('', 'GET', groupPath, 401);
  await request(other, 'GET', groupPath, 403, undefined, ownerSubject);
  await request(owner, 'POST', groupPath, 409, groupDraft, ownerSubject);
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { privatePlanningGroupAllowed: true, adultEligibilityVerified: false } });
  await request(owner, 'POST', groupPath, 409, groupDraft, ownerSubject);
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { privatePlanningGroupAllowed: true, adultEligibilityVerified: true } });
  await request(owner, 'POST', groupPath, 413, oversizedJsonBody(8192), ownerSubject);
  const privateGroup = await request(owner, 'POST', groupPath, 200, groupDraft, ownerSubject);
  assert.deepEqual(await request(owner, 'POST', groupPath, 200, groupDraft, ownerSubject), privateGroup);
  assert.equal(privateGroup.group.name, groupDraft.name);
  assert.ok(!('ownerId' in privateGroup.group));
  assert.deepEqual(await request(owner, 'GET', groupPath, 200, undefined, ownerSubject),
    { groups: [privateGroup.group], nextCursor: null, canCreate: true });
  assert.deepEqual(await request(other, 'GET', groupPath, 200, undefined, { 'X-Escapade-Subject': users[1].id }),
    { groups: [], nextCursor: null, canCreate: false });
  const invitee = await fixtureDb.user.update({
    where: { authUserId: users[1].id }, data: { privatePlanningGroupAllowed: true, adultEligibilityVerified: true }, select: { id: true },
  });
  const invite = { groupId: privateGroup.group.id, memberSubject: users[1].id, role: 'VIEWER' };
  await request(owner, 'PUT', groupPath, 413, oversizedJsonBody(8192), ownerSubject);
  const reportsPath = groupPath + '/reports';
  const report = { groupId: invite.groupId, category: 'PRIVACY' };
  await request('', 'POST', reportsPath, 401, report);
  await request(other, 'POST', reportsPath, 403, report, ownerSubject);
  await request(other, 'POST', reportsPath, 404, report, inviteeSubject);
  await request(other, 'PUT', groupPath, 404, { ...invite, memberSubject: users[0].id }, inviteeSubject);
  await request(owner, 'PUT', groupPath, 204, invite, ownerSubject);
  const firstInvite = (await request(other, 'GET', groupPath, 200, undefined, inviteeSubject)).groups[0].invitation.id;
  await request(other, 'POST', reportsPath, 404, report, inviteeSubject);
  await request(owner, 'PUT', groupPath, 204, invite, ownerSubject);
  assert.equal((await request(other, 'GET', groupPath, 200, undefined, inviteeSubject)).groups[0].invitation.id, firstInvite);
  await request(other, 'DELETE', groupPath, 404, { ...invite, confirmed: true }, inviteeSubject);
  await request(owner, 'DELETE', groupPath, 204, { ...invite, confirmed: true }, ownerSubject);
  await request(other, 'PATCH', groupPath, 404, { groupId: invite.groupId, invitationId: firstInvite }, inviteeSubject);
  await request(owner, 'PUT', groupPath, 204, invite, ownerSubject);
  const inviteePage = await request(other, 'GET', groupPath, 200, undefined, inviteeSubject);
  const membership = { groupId: invite.groupId, invitationId: inviteePage.groups[0].invitation.id };
  assert.notEqual(membership.invitationId, firstInvite);
  await request(owner, 'PATCH', groupPath, 404, membership, ownerSubject);
  await request(other, 'PATCH', groupPath, 404, { ...membership, invitationId: crypto.randomUUID() }, inviteeSubject);
  await request(other, 'PATCH', groupPath, 204, membership, inviteeSubject);
  await request(other, 'POST', reportsPath, 400, { ...report, category: 'unknown' }, inviteeSubject);
  await request(other, 'POST', reportsPath, 413, { ...report, extra: 'x'.repeat(4096) }, inviteeSubject);
  await Promise.all([1, 2].map(() => request(other, 'POST', reportsPath, 204, report, inviteeSubject)));
  assert.equal(await fixtureDb.planningGroupReport.count({ where: { groupId: invite.groupId } }), 1);
  const ownReports = (await request(other, 'GET', accountExport, 200, undefined, inviteeSubject)).groups.reports;
  assert.equal(ownReports.length, 1);
  assert.equal(ownReports[0].category, 'PRIVACY');
  assert.deepEqual((await request(owner, 'GET', accountExport, 200, undefined, ownerSubject)).groups.reports, []);
  const reviewPath = '/api/v1/operations/group-reports';
  const [reviewer, secondReviewer] = await Promise.all(reviewOperators.map(signIn));
  const reviewerSubject = { 'X-Escapade-Subject': reviewOperators[0].id };
  const secondReviewerSubject = { 'X-Escapade-Subject': reviewOperators[1].id };
  await request('', 'GET', reviewPath, 401);
  await request(owner, 'GET', reviewPath, 404, undefined, ownerSubject);
  await request(owner, 'GET', reviewPath, 403, undefined, reviewerSubject);
  for (const [cookie, isOperator] of [[owner, false], [reviewer, true]]) {
    const page = await fetch(origin + '/operations/group-reports', { headers: { Cookie: cookie },
      signal: AbortSignal.timeout(15000) });
    // Next can stream a not-found response after it has already sent HTTP 200.
    assert.ok(isOperator ? page.status === 200 : [200, 404].includes(page.status));
    assert.match(page.headers.get('cache-control'), /no-store/);
    const document = await page.text();
    if (!isOperator) {
      assert.match(document, /This page could not be found/);
      assert.doesNotMatch(document, /Group report review/);
    }
  }
  const { reports, nextCursor } = await request(reviewer, 'GET', reviewPath, 200, undefined, reviewerSubject);
  assert.equal(reports.length, 1);
  assert.equal(nextCursor, null);
  const [queuedReport] = reports;
  assert.deepEqual(Object.keys(queuedReport).sort(), ['category', 'createdAt', 'groupId', 'id']);
  assert.equal(queuedReport.groupId, invite.groupId);
  const acknowledge = { id: queuedReport.id, confirmed: true };
  await restartWithFeatureOverrides({ ESCAPADE_GROUP_REPORT_REVIEW_SUBJECTS: reviewOperators[1].id });
  await request(reviewer, 'GET', reviewPath, 404, undefined, reviewerSubject);
  await request(reviewer, 'PATCH', reviewPath, 404, acknowledge, reviewerSubject);
  const removedReviewerPage = await fetch(origin + '/operations/group-reports', {
    headers: { Cookie: reviewer }, signal: AbortSignal.timeout(15000),
  });
  assert.match(removedReviewerPage.headers.get('cache-control'), /no-store/);
  const removedReviewerDocument = await removedReviewerPage.text();
  assert.ok(removedReviewerDocument.includes('This page could not be found'));
  assert.ok(!removedReviewerDocument.includes('Group report review'));
  assert.deepEqual((await request(secondReviewer, 'GET', reviewPath, 200, undefined, secondReviewerSubject)).reports, [queuedReport]);
  await request(reviewer, 'GET', inventoryDetailPath, 200, undefined, reviewerSubject);

  await restartWithFeatureOverrides();
  assert.deepEqual((await request(reviewer, 'GET', reviewPath, 200, undefined, reviewerSubject)).reports, [queuedReport]);
  console.log('Verified group report reviewer removal and restoration with preserved queue and separate inventory access.');

  await request(other, 'PATCH', reviewPath, 404, acknowledge, inviteeSubject);
  await request(reviewer, 'PATCH', reviewPath, 400, { id: queuedReport.id }, reviewerSubject);
  await Promise.all([1, 2].map(() => request(reviewer, 'PATCH', reviewPath, 204, acknowledge, reviewerSubject)));
  await request(secondReviewer, 'PATCH', reviewPath, 409, acknowledge, secondReviewerSubject);
  assert.deepEqual(await request(reviewer, 'GET', reviewPath, 200, undefined, reviewerSubject), { reports: [], nextCursor: null });
  const reviewed = await fixtureDb.planningGroupReport.findUniqueOrThrow({ where: { id: queuedReport.id } });
  assert.equal(reviewed.reviewedBySubject, reviewOperators[0].id);
  assert.ok(reviewed.reviewedAt);
  await request(other, 'POST', reportsPath, 204, { ...report, category: 'UNSAFE_ACTIVITY' }, inviteeSubject);
  const [toEscalate] = (await request(reviewer, 'GET', reviewPath, 200, undefined, reviewerSubject)).reports;
  const escalation = { id: toEscalate.id, confirmed: true, action: 'escalate' };
  const resolution = { ...escalation, action: 'resolve_escalation' };
  await request(reviewer, 'PATCH', reviewPath, 409, resolution, reviewerSubject);
  await Promise.all([1, 2].map(() => request(reviewer, 'PATCH', reviewPath, 204, escalation, reviewerSubject)));
  assert.deepEqual((await request(reviewer, 'GET', reviewPath, 200, undefined, reviewerSubject)).reports, []);
  await request(secondReviewer, 'PATCH', reviewPath, 409, { id: toEscalate.id, confirmed: true }, secondReviewerSubject);
  const escalatedPath = reviewPath + '?queue=escalated';
  assert.deepEqual((await request(secondReviewer, 'GET', escalatedPath, 200, undefined, secondReviewerSubject)).reports, [toEscalate]);
  await request(secondReviewer, 'PATCH', reviewPath, 204, resolution, secondReviewerSubject);
  await request(secondReviewer, 'PATCH', reviewPath, 204, resolution, secondReviewerSubject);
  const resolved = await fixtureDb.planningGroupReport.findUniqueOrThrow({ where: { id: toEscalate.id } });
  assert.equal(resolved.escalatedBySubject, reviewOperators[0].id);
  assert.equal(resolved.reviewedBySubject, reviewOperators[1].id);
  assert.deepEqual((await request(reviewer, 'GET', escalatedPath, 200, undefined, reviewerSubject)).reports, []);
  const memberPage = await request(other, 'GET', groupPath, 200, undefined, inviteeSubject);
  assert.deepEqual(memberPage.groups, [{ id: membership.groupId, name: groupDraft.name, role: 'VIEWER' }]);
  const groupMessages = groupPath + '/messages';
  const groupMessageQuery = groupMessages + '?groupId=' + membership.groupId;
  const newMessage = { groupId: membership.groupId, operationId: crypto.randomUUID(), confirmed: true,
    body: 'Synthetic private planning message' };
  await request('', 'GET', groupMessageQuery, 401);
  await request(reviewer, 'GET', groupMessageQuery, 404, undefined, reviewerSubject);
  await request(other, 'POST', groupMessages, 404, newMessage, inviteeSubject);
  await request(owner, 'POST', groupMessages, 400, { ...newMessage, confirmed: false }, ownerSubject);
  const sentMessage = await request(owner, 'POST', groupMessages, 201, newMessage, ownerSubject);
  assert.deepEqual(await request(owner, 'POST', groupMessages, 200, newMessage, ownerSubject), sentMessage);
  const { message } = sentMessage;
  assert.equal(message.mine, true);
  assert.deepEqual(await request(other, 'GET', groupMessageQuery, 200, undefined, inviteeSubject),
    { messages: [{ ...message, mine: false }], nextCursor: null });
  await request(owner, 'POST', groupMessages, 409, { ...newMessage, body: 'Different text' }, ownerSubject);
  assert.deepEqual((await request(other, 'GET', accountExport, 200, undefined, inviteeSubject)).groups.messages, []);
  assert.deepEqual((await request(owner, 'GET', accountExport, 200, undefined, ownerSubject)).groups.messages, [
    { id: message.id, groupId: membership.groupId, body: message.body, createdAt: message.createdAt },
  ]);
  const groupItinerary = groupPath + '/itinerary';
  const itineraryQuery = groupItinerary + '?' + new URLSearchParams({ ...Object.fromEntries(approvedRange), groupId: membership.groupId });
  const share = { groupId: membership.groupId, slotId: approvedSlots[0].id, confirmed: true };
  await request('', 'GET', itineraryQuery, 401);
  await request(other, 'POST', groupItinerary, 404, share, inviteeSubject);
  await request(owner, 'POST', groupItinerary, 400, { ...share, confirmed: false }, ownerSubject);
  await request(owner, 'POST', groupItinerary, 413, oversizedJsonBody(4096), ownerSubject);
  const shared = await request(owner, 'POST', groupItinerary, 200, share, ownerSubject);
  assert.deepEqual(await request(owner, 'POST', groupItinerary, 200, share, ownerSubject), shared);
  assert.deepEqual(Object.keys(shared.item).sort(), ['endsAt', 'id', 'startsAt', 'timeZone', 'title']);
  assert.deepEqual(await request(other, 'GET', itineraryQuery, 200, undefined, inviteeSubject), { items: [{ ...shared.item, canRetract: false }] });
  const retract = { groupId: membership.groupId, itemId: shared.item.id, confirmed: true };
  await request(other, 'DELETE', groupItinerary, 404, retract, inviteeSubject);
  await request(owner, 'DELETE', groupItinerary, 204, retract, ownerSubject);
  assert.deepEqual(await request(other, 'GET', itineraryQuery, 200, undefined, inviteeSubject), { items: [] });
  const groupExpenses = groupPath + '/expenses';
  const split = { groupId: membership.groupId, expenseId: paid.expense.id, operationId: "http-first-allocation",
    participantSubjects: users.map(user => user.id), confirmed: true };
  await request(owner, 'POST', groupExpenses, 400, { ...split, confirmed: false }, ownerSubject);
  await request(other, 'POST', groupExpenses, 404, split, inviteeSubject);
  await request(owner, 'POST', groupExpenses, 413, oversizedJsonBody(32 * 1024), ownerSubject);
  const allocated = await request(owner, 'POST', groupExpenses, 201, split, ownerSubject);
  assert.deepEqual(await request(owner, 'POST', groupExpenses, 200,
    { ...split, participantSubjects: [...split.participantSubjects].reverse() }, ownerSubject), allocated);
  const shareQuery = groupExpenses + '?' + new URLSearchParams({ groupId: membership.groupId, allocationId: allocated.allocationId });
  const ownShare = (await request(owner, 'GET', shareQuery, 200, undefined, ownerSubject)).share;
  const memberShare = (await request(other, 'GET', shareQuery, 200, undefined, inviteeSubject)).share;
  assert.deepEqual(Object.keys(memberShare).sort(), ['amountMinor', 'currency', 'id']);
  assert.equal(ownShare.currency, 'USD');
  assert.equal(BigInt(ownShare.amountMinor) + BigInt(memberShare.amountMinor), 1199n);
  const shareList = groupExpenses + '?' + new URLSearchParams({ groupId: membership.groupId });
  assert.deepEqual(await request(owner, 'GET', shareList, 200, undefined, ownerSubject), { shares: [{ ...ownShare, canWithdraw: true }], nextCursor: null });
  assert.deepEqual(await request(other, 'GET', shareList, 200, undefined, inviteeSubject), { shares: [{ ...memberShare, canWithdraw: false }], nextCursor: null });
  assert.deepEqual(await request(other, 'GET', shareList + '&after=' + allocated.allocationId, 200, undefined, inviteeSubject),
    { shares: [], nextCursor: null });
  await request(other, 'POST', reportsPath, 204, { ...report, category: 'HARASSMENT' }, inviteeSubject);
  const [safetyReport] = (await request(reviewer, 'GET', reviewPath, 200, undefined, reviewerSubject)).reports;
  const suspend = { groupId: membership.groupId, id: safetyReport.id, action: 'suspend_group',
    operationId: crypto.randomUUID(), confirmed: true };
  await request(owner, 'PATCH', reviewPath, 404, suspend, ownerSubject);
  await request(reviewer, 'PATCH', reviewPath, 404, suspend, reviewerSubject);
  await request(reviewer, 'PATCH', reviewPath, 204, { id: safetyReport.id, action: 'escalate', confirmed: true }, reviewerSubject);
  const beforePause = await request(owner, 'POST', groupItinerary, 200, share, ownerSubject);
  await Promise.all([1, 2].map(() => request(reviewer, 'PATCH', reviewPath, 204, suspend, reviewerSubject)));
  assert.equal((await request(other, 'GET', groupPath, 200, undefined, inviteeSubject)).groups[0].suspended, true);
  await request(other, 'GET', itineraryQuery, 404, undefined, inviteeSubject);
  await request(owner, 'POST', groupItinerary, 404, share, ownerSubject);
  await request(other, 'GET', groupMessageQuery, 404, undefined, inviteeSubject);
  await request(owner, 'POST', groupMessages, 404, newMessage, ownerSubject);
  const withdrawMessage = { groupId: membership.groupId, id: message.id, confirmed: true };
  await request(other, 'DELETE', groupMessages, 404, withdrawMessage, inviteeSubject);
  await request(owner, 'DELETE', groupMessages, 204, withdrawMessage, ownerSubject);
  await request(owner, 'DELETE', groupMessages, 204, withdrawMessage, ownerSubject);

  await request(other, 'GET', shareQuery, 404, undefined, inviteeSubject);
  await request(owner, 'POST', groupExpenses, 404, split, ownerSubject);
  await request(owner, 'PUT', groupPath, 404, invite, ownerSubject);
  const pausedArchive = (await request(owner, 'GET', accountExport, 200, undefined, ownerSubject)).groups;
  assert.deepEqual(pausedArchive.publications, []);
  assert.deepEqual(pausedArchive.expenseShares, []);
  await request(other, 'POST', reportsPath, 204, report, inviteeSubject);
  await request(owner, 'DELETE', groupItinerary, 204,
    { groupId: membership.groupId, itemId: beforePause.item.id, confirmed: true }, ownerSubject);
  const pausedPath = reviewPath + '?queue=suspended';
  await request(owner, 'GET', pausedPath, 404, undefined, ownerSubject);
  const { groups: pausedGroups } = await request(secondReviewer, 'GET', pausedPath, 200, undefined, secondReviewerSubject);
  assert.deepEqual(pausedGroups.map(group => group.id), [membership.groupId]);
  const resume = { groupId: membership.groupId, action: 'resume_group', operationId: crypto.randomUUID(), confirmed: true,
    expectedSuspendedAt: pausedGroups[0].suspendedAt };
  await request(secondReviewer, 'PATCH', reviewPath, 409, {
    ...resume, expectedSuspendedAt: new Date(Date.parse(resume.expectedSuspendedAt) - 1).toISOString(),
  }, secondReviewerSubject);
  await request(secondReviewer, 'PATCH', reviewPath, 204, resume, secondReviewerSubject);
  assert.deepEqual(await request(other, 'GET', groupMessageQuery, 200, undefined, inviteeSubject),
    { messages: [], nextCursor: null });
  await request(owner, 'POST', groupMessages, 409, newMessage, ownerSubject);
  const withdrawnMessage = await fixtureDb.planningGroupMessage.findUniqueOrThrow({ where: { id: message.id } });
  assert.equal(withdrawnMessage.body, "");

  await request(reviewer, 'PATCH', reviewPath, 204, suspend, reviewerSubject);
  assert.deepEqual(await request(secondReviewer, 'GET', pausedPath, 200, undefined, secondReviewerSubject),
    { groups: [], nextCursor: null });
  assert.deepEqual(await request(other, 'GET', shareQuery, 200, undefined, inviteeSubject), { share: memberShare });
  assert.equal(await fixtureDb.planningGroupSafetyAction.count({ where: { groupId: membership.groupId } }), 2);
  await request(secondReviewer, 'PATCH', reviewPath, 204,
    { id: safetyReport.id, action: 'resolve_escalation', confirmed: true }, secondReviewerSubject);
  const allocationWithdrawal = { groupId: membership.groupId, allocationId: allocated.allocationId, confirmed: true };
  await request(owner, 'DELETE', groupExpenses, 400, { ...allocationWithdrawal, confirmed: false }, ownerSubject);
  await request(other, 'DELETE', groupExpenses, 404, allocationWithdrawal, inviteeSubject);
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { privatePlanningGroupAllowed: false } });
  await request(owner, 'DELETE', groupExpenses, 204, allocationWithdrawal, ownerSubject);
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { privatePlanningGroupAllowed: true, adultEligibilityVerified: true } });
  assert.deepEqual(await request(other, 'GET', shareList, 200, undefined, inviteeSubject), { shares: [], nextCursor: null });
  assert.equal((await fixtureDb.budgetExpense.findUniqueOrThrow({ where: { id: paid.expense.id } })).amountMinor, 1199n);
  await request(owner, 'POST', groupExpenses, 409, split, ownerSubject);
  const replacementAllocation = await request(owner, 'POST', groupExpenses, 201,
    { ...split, operationId: 'http-replacement-allocation' }, ownerSubject);
  await request(owner, 'POST', groupExpenses, 409, split, ownerSubject);
  assert.notEqual(replacementAllocation.allocationId, allocated.allocationId);
  const departingMessage = await fixtureDb.planningGroupMessage.create({
    data: { groupId: membership.groupId, authorId: invitee.id, operationId: crypto.randomUUID(),
      body: 'Synthetic message to retract on departure' },
  });
  await request(other, 'DELETE', groupPath, 400, { groupId: membership.groupId }, inviteeSubject);
  await fixtureDb.user.update({ where: { id: invitee.id }, data: { adultEligibilityVerified: false } });
  await request(other, 'POST', reportsPath, 404, report, inviteeSubject);
  assert.deepEqual(await request(owner, "GET", shareList, 200, undefined, ownerSubject), { shares: [], nextCursor: null });
  await request(other, 'DELETE', groupPath, 204, { groupId: membership.groupId, confirmed: true }, inviteeSubject);
  const retractedMessage = await fixtureDb.planningGroupMessage.findUniqueOrThrow({ where: { id: departingMessage.id } });
  assert.equal(retractedMessage.body, '');
  assert.ok(retractedMessage.withdrawnAt);
  await request(other, 'PATCH', groupPath, 404, membership, inviteeSubject);
  await request(other, 'GET', itineraryQuery, 404, undefined, inviteeSubject);
  const replacementShareQuery = shareList + '&allocationId=' + replacementAllocation.allocationId;
  await request(other, 'GET', replacementShareQuery, 404, undefined, inviteeSubject);
  await request(owner, 'GET', replacementShareQuery, 404, undefined, ownerSubject);
  await request(other, 'GET', shareList, 404, undefined, inviteeSubject);
  assert.deepEqual(await request(owner, 'GET', shareList, 200, undefined, ownerSubject), { shares: [], nextCursor: null });
  await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { privatePlanningGroupAllowed: false } });
  assert.deepEqual(await request(owner, 'GET', groupPath, 200, undefined, ownerSubject), { groups: [], nextCursor: null, canCreate: false });
  const grantsPath = '/api/v1/account/availability-grants';
  await request(owner, 'POST', grantsPath, 413, { consumerId: 'x'.repeat(4096) }, ownerSubject);
  const accessTime = new Date();
  const seededGrant = await fixtureDb.psAiaAvailabilityGrant.create({
    data: { userId: exportOwner.id, consumerId: 'fixture-consumer', startsAt: accessTime,
      endsAt: new Date(+accessTime + 3600_000), expiresAt: new Date(+accessTime + 3600_000),
      accesses: { create: { accessedAt: accessTime } } },
  });
  const grantPath = grantsPath + '?id=' + seededGrant.id;
  const grantOtherSubject = { 'X-Escapade-Subject': users[1].id };
  try {
    await request('', 'GET', grantsPath, 401);
    await request(other, 'GET', grantsPath, 403, undefined, ownerSubject);
    const grants = await request(owner, 'GET', grantsPath, 200, undefined, ownerSubject);
    assert.deepEqual(grants.grants.map(grant => grant.id), [seededGrant.id]);
    assert.equal(grants.grants[0].revokedAt, null);
    assert.deepEqual(await request(other, 'GET', grantsPath, 200, undefined, grantOtherSubject), { grants: [], next: null });
    await request(other, 'GET', grantPath, 404, undefined, grantOtherSubject);
    await request(other, 'DELETE', grantPath, 404, undefined, grantOtherSubject);
    assert.deepEqual(await request(owner, 'GET', grantPath, 200, undefined, ownerSubject),
      { access: { consumerId: 'fixture-consumer', accessedAt: [accessTime.toISOString()] } });
    await Promise.all([
      request(owner, 'DELETE', grantPath, 204, undefined, ownerSubject),
      request(owner, 'DELETE', grantPath, 204, undefined, ownerSubject),
    ]);
    const revoked = await request(owner, 'GET', grantsPath, 200, undefined, ownerSubject);
    assert.ok(revoked.grants[0].revokedAt);
    await request(owner, 'DELETE', grantPath, 204, undefined, ownerSubject);
    await request(other, 'DELETE', grantPath, 404, undefined, grantOtherSubject);
    assert.equal((await request(owner, 'GET', grantsPath, 200, undefined, ownerSubject)).grants[0].revokedAt,
      revoked.grants[0].revokedAt);
    assert.equal((await request(owner, 'GET', grantPath, 200, undefined, ownerSubject)).access.accessedAt.length, 1);
    const older = new Date(+accessTime - 1000);
    await fixtureDb.psAiaAvailabilityAccess.createMany({
      data: Array.from({ length: 25 }, () => ({ grantId: seededGrant.id, accessedAt: older })),
    });
    const firstPage = (await request(owner, 'GET', grantPath, 200, undefined, ownerSubject)).access;
    assert.ok(firstPage.next);
    assert.deepEqual(firstPage.accessedAt, [accessTime.toISOString(), ...Array(24).fill(older.toISOString())]);
    const nextPage = grantPath + '&accessAfter=' + firstPage.next;
    assert.deepEqual((await request(owner, 'GET', nextPage, 200, undefined, ownerSubject)).access,
      { consumerId: 'fixture-consumer', accessedAt: [older.toISOString()] });
    await request(other, 'GET', nextPage, 404, undefined, grantOtherSubject);
    await request(owner, 'GET', grantPath + '&accessAfter=missing-cursor', 404, undefined, ownerSubject);
    await request(owner, 'GET', grantsPath + '?accessAfter=' + firstPage.next, 400, undefined, ownerSubject);
  } finally {
    await fixtureDb.psAiaAvailabilityGrant.delete({ where: { id: seededGrant.id } });
  }
  assert.deepEqual(await request(owner, 'GET', grantsPath + '?options=1', 200, undefined, ownerSubject),
    { consumers: ['fixture-consumer', 'foreign-consumer'] });
  const consent = {
    consumerId: 'fixture-consumer', confirmed: true, from: scheduled.startsAt,
    to: scheduled.endsAt, expiresAt: new Date(+accessTime + 7200_000).toISOString(),
  };
  await request(owner, 'POST', grantsPath, 400, { ...consent, confirmed: false }, ownerSubject);
  await request(owner, 'POST', grantsPath, 403, { ...consent, consumerId: 'unconfigured' }, ownerSubject);
  await request(owner, 'POST', grantsPath, 409, { ...consent, to: consent.from }, ownerSubject);
  const consentResults = await Promise.all([1, 2].map(() => request(owner, 'POST', grantsPath, 200, consent, ownerSubject)));
  assert.deepEqual(consentResults[0], consentResults[1]);
  const issued = consentResults[0].grant.id;
  try {
    const read = { grantId: issued, from: consent.from, to: consent.to };
    const auth = { 'X-Escapade-Consumer': 'fixture-consumer', Authorization: 'Bearer ' + consumerToken };
    const foreign = { 'X-Escapade-Consumer': 'foreign-consumer', Authorization: 'Bearer ' + foreignConsumerToken };
    await request(owner, 'POST', transportPath, 401, read);
    await request('', 'POST', transportPath, 401, read, { ...auth, Authorization: foreign.Authorization });
    await request('', 'POST', transportPath, 404, read, foreign);
    await request('', 'POST', transportPath, 404, { ...read, from: new Date(Date.parse(read.from) - 1000).toISOString() }, auth);
    await request('', 'POST', transportPath, 413, oversizedJsonBody(4096), auth);
    assert.deepEqual(await request('', 'POST', transportPath, 200, read, auth),
      { version: 1, busy: [{ startsAt: scheduled.startsAt, endsAt: scheduled.endsAt }] });
    assert.equal((await request(owner, 'GET', grantsPath + '?id=' + issued, 200, undefined, ownerSubject)).access.accessedAt.length, 1);
    const replacement = randomBytes(32).toString('base64url');
    const rotatedHashes = JSON.stringify({
      ...JSON.parse(consumerHashes), 'fixture-consumer': createHash('sha256').update(replacement).digest('hex'),
    });
    const rotated = { ...auth, Authorization: 'Bearer ' + replacement };
    await stopApp();
    await startApp(undefined, undefined, undefined, undefined, rotatedHashes);
    await request('', 'POST', transportPath, 401, read, auth);
    assert.deepEqual(await request('', 'POST', transportPath, 200, read, rotated),
      { version: 1, busy: [{ startsAt: scheduled.startsAt, endsAt: scheduled.endsAt }] });
    assert.equal((await request(owner, 'GET', grantsPath + '?id=' + issued, 200, undefined, ownerSubject)).access.accessedAt.length, 2);
    await request(owner, 'DELETE', grantsPath + '?id=' + issued, 204, undefined, ownerSubject);
    await request('', 'POST', transportPath, 404, read, rotated);
    await request(owner, 'POST', grantsPath, 409, consent, ownerSubject);
    await fixtureDb.$executeRaw`
      UPDATE "PsAiaConsumerQuota" SET "requests" = 30,
        "minute" = date_trunc('minute', statement_timestamp()) + interval '1 minute'
      WHERE "consumerId" = 'fixture-consumer'
    `;
    const limited = await fetch(origin + transportPath, {
      method: 'POST', headers: { ...rotated, 'Content-Type': 'application/json' }, body: JSON.stringify(read),
      signal: AbortSignal.timeout(15000),
    });
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '60');
    assert.deepEqual(await limited.json(), { code: 'consumer_rate_limited' });
    assert.equal((await request(owner, 'GET', grantsPath + '?id=' + issued, 200, undefined, ownerSubject)).access.accessedAt.length, 2);
  } finally {
    await fixtureDb.psAiaAvailabilityGrant.delete({ where: { id: issued } });
    await fixtureDb.psAiaConsumerQuota.deleteMany({ where: { consumerId: { in: ['fixture-consumer', 'foreign-consumer'] } } });
  }
  const exportMarker = 'synthetic-large-archive';
  const withLargeArchive = async check => {
    const data = Array.from({ length: 1001 }, (_, index) => ({
      id: exportMarker + String(index).padStart(4, '0'), userId: exportOwner.id, category: exportMarker,
      amount: index, direction: 'spend',
    }));
    let groupId;
    try {
      await fixtureDb.budgetLog.createMany({ data });
      const group = await fixtureDb.planningGroup.create({ data: { ownerId: exportOwner.id, name: exportMarker } });
      groupId = group.id;
      await fixtureDb.planningGroupMessage.createMany({ data: Array.from({ length: 1001 }, (_, index) => ({
        groupId, authorId: exportOwner.id, operationId: crypto.randomUUID(),
        body: exportMarker + String(index).padStart(4, '0'),
      })) });
      await check();
    } finally {
      if (groupId) await fixtureDb.planningGroup.delete({ where: { id: groupId } });
      await fixtureDb.budgetLog.deleteMany({ where: { userId: exportOwner.id, category: exportMarker } });
      await fixtureDb.$disconnect();
    }
  };
  await withLargeArchive(async () => {
    const response = await fetch(origin + accountExport, { headers: { Cookie: owner, ...ownerSubject } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.match(response.headers.get('content-disposition'), /escapade-account\.json/);
    const archive = await response.json();
    assert.deepEqual(archive.legacy.budgetHistory.map(row => row.amount), Array.from({ length: 1001 }, (_, index) => index));
    assert.deepEqual(archive.groups.messages.map(row => row.body),
      Array.from({ length: 1001 }, (_, index) => exportMarker + String(index).padStart(4, '0')));
    assert.equal(archive.pagination, undefined);
    const otherArchive = await request(other, 'GET', accountExport, 200, undefined, { 'X-Escapade-Subject': users[1].id });
    assert.deepEqual(otherArchive.legacy.budgetHistory, []);
    assert.deepEqual(otherArchive.groups.messages, []);
  });
  const deletionPath = '/api/v1/account/deletion-request';
  const deletion = { id: crypto.randomUUID(), confirmed: true };
  const otherSubject = { 'X-Escapade-Subject': users[1].id };
  await request('', 'GET', deletionPath, 401);
  await request(other, 'POST', deletionPath, 403, deletion, ownerSubject);
  await request(owner, 'POST', deletionPath, 400, { ...deletion, confirmed: false }, ownerSubject);
  await request(owner, 'POST', deletionPath, 413, oversizedJsonBody(4096), ownerSubject);
  const submissions = await Promise.all([201, 200].map(async () => {
    const response = await fetch(origin + deletionPath, {
      method: 'POST', headers: { Cookie: owner, 'Content-Type': 'application/json', ...ownerSubject },
      body: JSON.stringify(deletion), signal: AbortSignal.timeout(15000),
    });
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    return { status: response.status, data: await response.json() };
  }));
  assert.deepEqual(submissions.map(item => item.status).sort(), [200, 201]);
  assert.deepEqual(submissions[0].data, submissions[1].data);
  assert.equal((await request(owner, 'GET', deletionPath, 200, undefined, ownerSubject)).request.id, deletion.id);
  assert.deepEqual(await request(other, 'GET', deletionPath, 200, undefined, otherSubject), { request: null });
  await request(other, 'DELETE', deletionPath, 404, deletion, otherSubject);
  await request(owner, 'POST', deletionPath, 409, { ...deletion, id: crypto.randomUUID() }, ownerSubject);
  await request(owner, 'DELETE', deletionPath, 204, deletion, ownerSubject);
  await request(owner, 'DELETE', deletionPath, 204, deletion, ownerSubject);
  await request(owner, 'POST', deletionPath, 409, deletion, ownerSubject);
  assert.deepEqual(await request(owner, 'GET', deletionPath, 200, undefined, ownerSubject), { request: null });
  assert.equal((await request(owner, 'GET', completion, 200)).completion.reflection, 'Fixture-only private reflection');
  console.log('Verified production HTTP workflow with two sessions through the local Auth fixture.');
  if (process.env.ESCAPADE_BROWSER_PATH) {
    try {
      await fixtureDb.externalEvent.createMany({
        data: [catalogEvent('keep', hour + 30 * 60_000, 15), catalogEvent('omit', hour + 45 * 60_000, 15)],
      });
    } finally {
      await fixtureDb.$disconnect();
    }
    await verifyOfflineBrowser(process.env.ESCAPADE_BROWSER_PATH, origin, stopApp, startApp, {
      cookies: [owner, other], users,
      reviewCookie: reviewer,
      inventoryOperatorCookie: inventoryOperator,
      recoveryEmail: recoveryUser.email,
      verifyRecoveryPassword: async () => {
        for (const [password, status] of [['fixture-password', 401], ['SyntheticRecovery123!', 200]]) {
          const response = await fetch(authUrl + '/auth/v1/token?grant_type=password', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: recoveryUser.email, password }),
          });
          assert.equal(response.status, status);
          await response.body?.cancel();
        }
      },
      withLargeArchive,
      withAvailabilityGrant: async check => {
        const now = new Date();
        const grant = await fixtureDb.psAiaAvailabilityGrant.create({
          data: { userId: exportOwner.id, consumerId: 'browser-fixture-consumer', startsAt: now,
            endsAt: new Date(+now + 3600_000), expiresAt: new Date(+now + 3600_000),
            accesses: { create: Array.from({ length: 26 }, (_, index) => ({ accessedAt: new Date(+now - index * 1000) })) } },
        });
        try {
          const revokedAt = async () => (await fixtureDb.psAiaAvailabilityGrant.findUniqueOrThrow({
            where: { id: grant.id }, select: { revokedAt: true },
          })).revokedAt?.toISOString();
          await check(grant.id, revokedAt);
          assert.ok(await revokedAt());
        } finally {
          await fixtureDb.psAiaAvailabilityGrant.delete({ where: { id: grant.id } });
          await fixtureDb.$disconnect();
        }
      },
      revokeDevice: async id => request(owner, 'DELETE', '/api/v1/planner/devices', 204, { id },
        { 'X-Escapade-Subject': users[0].id }),
      readPrivateGroupExpenseShares: async groupName => {
        const group = await fixtureDb.planningGroup.findFirstOrThrow({ where: { ownerId: exportOwner.id, name: groupName } });
        const query = groupExpenses + '?' + new URLSearchParams({ groupId: group.id });
        const pages = await Promise.all([
          request(owner, 'GET', query, 200, undefined, ownerSubject),
          request(other, 'GET', query, 200, undefined, inviteeSubject),
        ]);
        return pages.map(page => {
          assert.equal(page.shares.length, 1);
          return page.shares[0];
        });
      },
      withReservationEligibility: async check => {
        await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { marketplaceReservationAllowed: true, adultEligibilityVerified: true } });
        const setInventoryActive = active => fixtureDb.marketplaceInventory.update({ where: { id: inventory.id }, data: { active } });
        try {
          await check(inventory.id);
        } finally {
          await setInventoryActive(true);
          await fixtureDb.user.update({ where: { id: exportOwner.id }, data: { marketplaceReservationAllowed: false } });
        }
      },
      withPrivateGroupEligibility: async check => {
        const authUserIds = users.map(user => user.id);
        await fixtureDb.user.updateMany({ where: { authUserId: { in: authUserIds } }, data: { privatePlanningGroupAllowed: true, adultEligibilityVerified: true } });
        try {
          await check();
        } finally {
          await fixtureDb.user.updateMany({ where: { authUserId: { in: authUserIds } }, data: { privatePlanningGroupAllowed: false } });
        }
      },
      itineraryBudgetId: created.budget.id,
      expireItineraryDrafts: async () => {
        const { count } = await fixtureDb.itineraryDraft.updateMany({
          where: { userId: exportOwner.id, budgetId: created.budget.id, expiresAt: { gt: new Date() } },
          data: { expiresAt: new Date() },
        });
        assert.ok(count > 0);
      },
      verifyEditedItinerary: async () => {
        const { slots } = await request(owner, 'GET', approvedPath, 200);
        assert.deepEqual(slots.map(slot => slot.title), ['Synthetic art itinerary available', 'Synthetic art itinerary keep']);
        assert.equal((await request(owner, 'GET', path + '/summary', 200)).budget.outstandingMinor, '1450');
      },
      completionFixtureEnd: scheduled.startsAt,
      savedListing: distantListing,
      withTravelSlots: async (day, check) => {
        const venues = [
          ['Browser travel origin', '02:00', '02:15', 'too-far'],
          ['Browser travel destination', '03:00', '03:15', 'first'],
        ].map(([title, start, end, event]) => ({
          id: crypto.randomUUID(), title, event,
          startsAt: new Date(day + 'T' + start + ':00.000Z'), endsAt: new Date(day + 'T' + end + ':00.000Z'),
        }));
        const ids = venues.map(venue => venue.id);
        const periodId = crypto.randomUUID();
        const catalogRows = venues.map((venue, index) => ({
          ...catalogEvent('browser travel ' + venue.event, +venue.startsAt, 15),
          lng: index === 0 ? -82.8058 : -83.0458,
        }));
        try {
          await fixtureDb.externalEvent.createMany({ data: catalogRows });
          await fixtureDb.budgetPeriod.create({ data: {
            id: periodId, userId: exportOwner.id, currency: 'USD', limitMinor: 1000,
            startsAt: new Date(day + 'T00:00:00.000Z'), endsAt: new Date(day + 'T04:00:00.000Z'),
          } });
          for (const { event, ...slot } of venues) {
            await fixtureDb.plannerSlot.create({ data: {
              ...slot, userId: exportOwner.id, operationId: crypto.randomUUID(), timeZone: 'UTC',
              catalogEventId: 'http-itinerary-browser-travel-' + event,
              commitments: { create: {
                id: 'itinerary_' + slot.id + '_http-itinerary-browser-travel-' + event, periodId, amountMinor: 0,
              } },
            } });
          }
          await check(venues[0].title);
        } finally {
          await fixtureDb.budgetCommitment.deleteMany({ where: { plannerSlotId: { in: ids } } });
          await fixtureDb.plannerSlot.deleteMany({ where: { id: { in: ids } } });
          await fixtureDb.budgetPeriod.deleteMany({ where: { id: periodId } });
          await fixtureDb.externalEvent.deleteMany({ where: { id: { in: catalogRows.map(row => row.id) } } });
        }
      },
      createSlot: async (input, account = 0) => (await request(account === 0 ? owner : other, 'POST', '/api/v1/planner/slots', 201, input)).slot,
      reviseSlot: async ({ id, revision, title, startsAt, endsAt, timeZone }) =>
        (await request(owner, 'PATCH', '/api/v1/planner/slots/' + id, 200, {
          expectedRevision: revision, operationId: crypto.randomUUID(), title, startsAt, endsAt, timeZone,
        })).slot,
      readCompletion: async id => (await request(owner, 'GET', '/api/v1/planner/slots/' + id + '/completion', 200)).completion,
      saveReflection: async (id, reflection, previousReflection) =>
        (await request(owner, 'PUT', '/api/v1/planner/slots/' + id + '/completion', 200,
          { reflection, previousReflection }, ownerBinding)).completion,
      verify: async (title, day) => {
        const range = new URLSearchParams({ from: day + 'T00:00:00.000Z', to: day + 'T23:59:59.999Z' });
        return (await request(owner, 'GET', '/api/v1/planner/slots?' + range, 200))
          .slots.filter(slot => slot.title === title);
      },
    });
  }
  const direct = { operationId: crypto.randomUUID(), amountMinor: '125', occurredAt: new Date().toISOString(),
    description: 'Synthetic direct expense', category: '  Transport  ' };
  await request(other, 'POST', path + '/expenses', 404, direct);
  const expenses = await Promise.all([201, 200].map(async () => {
    const response = await fetch(origin + path + '/expenses', {
      method: 'POST', headers: { Cookie: owner, 'Content-Type': 'application/json' },
      body: JSON.stringify(direct), signal: AbortSignal.timeout(15000),
    });
    return { status: response.status, data: await response.json() };
  }));
  assert.deepEqual(expenses.map(result => result.status).sort(), [200, 201]);
  assert.equal(expenses[0].data.expense.id, expenses[1].data.expense.id);
  assert.equal(expenses[0].data.expense.commitmentId, null);
  assert.equal(expenses[0].data.expense.category, 'Transport');
  const categoryPath = path + '/expenses/' + expenses[0].data.expense.id + '/category';
  const categoryEdit = { category: 'Dining', expectedRevision: 0 };
  await request(other, 'PATCH', categoryPath, 404, categoryEdit, { 'X-Escapade-Subject': users[1].id });
  await request(owner, 'PATCH', categoryPath, 204, categoryEdit, ownerSubject);
  await request(owner, 'PATCH', categoryPath, 204, categoryEdit, ownerSubject);
  await request(owner, 'PATCH', categoryPath, 409, { ...categoryEdit, category: 'Other' }, ownerSubject);
  const replayed = await request(owner, 'POST', path + '/expenses', 200, direct);
  assert.equal(replayed.expense.category, 'Dining');
  assert.equal(replayed.expense.amountMinor, '125');
  await request(owner, 'PATCH', categoryPath, 204, { category: 'Transport', expectedRevision: 1 }, ownerSubject);
  await request(owner, 'POST', path + '/expenses', 409, { ...direct, category: 'Dining' });
  await request(owner, 'POST', path + '/expenses', 400, { ...direct, category: 'a'.repeat(61) });
  await request(owner, 'POST', path + '/expenses', 409, { ...direct, amountMinor: '126' });
  const expensePath = path + '/expenses';
  await request(other, 'GET', expensePath, 404);
  const initialHistory = await request(owner, 'GET', expensePath, 200);
  assert.ok(initialHistory.expenses.some(row => row.description === direct.description && row.amountMinor === '125' &&
    row.category === 'Transport'));
  assert.ok(initialHistory.expenses.some(row => row.commitmentId === linked.commitment.id && row.amountMinor === '1199'));
  await request(other, 'GET', '/api/v1/budgets/' + otherBudget.budget.id + '/expenses?after=' + initialHistory.expenses[0].id, 400);
  try {
    await fixtureDb.budgetExpense.createMany({ data: Array.from({ length: 26 }, () => ({
      periodId: created.budget.id, occurredAt: new Date(direct.occurredAt), amountMinor: BigInt('9007199254740993'),
      category: 'Transport',
    })) });
  } finally {
    await fixtureDb.$disconnect();
  }
  const first = await request(owner, 'GET', expensePath, 200);
  const categoryBalance = await request(owner, 'GET', path + '/summary', 200);
  assert.deepEqual(categoryBalance.categories[0],
    { category: 'Transport', spentMinor: (26n * 9007199254740993n + 125n).toString() });
  assert.equal(first.expenses.length, 25);
  const second = await request(owner, 'GET', expensePath + '?after=' + first.nextCursor, 200);
  assert.equal(second.nextCursor, null);
  const all = [...first.expenses, ...second.expenses];
  assert.equal(all.length, initialHistory.expenses.length + 26);
  assert.equal(new Set(all.map(row => row.id)).size, all.length);
  assert.equal(all.filter(row => row.amountMinor === '9007199254740993').length, 26);
  const transportQuery = expensePath + '?category=Transport';
  const filteredExpenses = await request(owner, 'GET', transportQuery, 200);
  assert.equal(filteredExpenses.expenses.length, 25);
  assert.ok(filteredExpenses.nextCursor);
  const olderTransport = await request(owner, 'GET', transportQuery + '&after=' + filteredExpenses.nextCursor, 200);
  const transportExpenses = [...filteredExpenses.expenses, ...olderTransport.expenses];
  assert.deepEqual(transportExpenses, all.filter(expense => expense.category === 'Transport'));
  assert.equal(olderTransport.nextCursor, null);
  const anchorExpense = filteredExpenses.expenses.at(-1);
  const anchorCategoryPath = expensePath + '/' + anchorExpense.id + '/category';
  await request(owner, 'PATCH', anchorCategoryPath, 204, { category: 'Transit', expectedRevision: anchorExpense.categoryRevision }, ownerSubject);
  await request(owner, 'GET', transportQuery + '&after=' + anchorExpense.id, 400);
  const refreshedTransport = await request(owner, 'GET', transportQuery, 200);
  assert.ok(refreshedTransport.expenses.every(expense => expense.id !== anchorExpense.id));
  await request(owner, 'PATCH', anchorCategoryPath, 204, { category: 'Transport', expectedRevision: anchorExpense.categoryRevision + 1 }, ownerSubject);

  const uncategorized = await request(owner, 'GET', expensePath + '?category=', 200);
  assert.deepEqual(uncategorized.expenses, all.filter(expense => expense.category === null));
  await request(owner, 'GET', expensePath + '?category=&after=' + filteredExpenses.nextCursor, 400);
  await request(owner, 'GET', transportQuery + '&category=other', 400);
  await request(other, 'GET', transportQuery, 404);
  assert.deepEqual((await request(owner, 'GET', expensePath + '?category=%25', 200)).expenses, []);
  const activeBudgetPath = '/api/v1/budgets/active';
  const foreignBudgetSubject = { 'X-Escapade-Subject': users[1].id };
  const inactivePeriods = [];
  for (const offset of [-3, 2]) {
    const startsAt = new Date(Date.now() + offset * 86_400_000);
    const endsAt = new Date(+startsAt + 86_400_000);
    const { budget: inactive } = await request(owner, 'POST', '/api/v1/budgets', 201,
      { ...budget, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() });
    inactivePeriods.push(inactive.id);
  }
  await request('', 'GET', activeBudgetPath, 401);
  await request(owner, 'GET', activeBudgetPath, 403);
  await request(other, 'GET', activeBudgetPath, 403, undefined, ownerSubject);
  const activeBudgets = await request(owner, 'GET', activeBudgetPath, 200, undefined, ownerSubject);
  assert.deepEqual(activeBudgets.budgets.find(row => row.id === created.budget.id), categoryBalance.budget);
  assert.ok(activeBudgets.budgets.every(row => !inactivePeriods.includes(row.id)));
  const otherActiveBudgets = await request(other, 'GET', activeBudgetPath, 200, undefined, foreignBudgetSubject);
  assert.deepEqual(otherActiveBudgets.budgets.map(row => row.id), [otherBudget.budget.id]);
  const exportPath = path + '/export';
  await request('', 'GET', exportPath, 401);
  await request(other, 'GET', exportPath, 404);
  await request(owner, 'GET', exportPath, 403, undefined, { 'X-Escapade-Subject': users[1].id });
  const exportResponse = await fetch(origin + exportPath, {
    headers: { Cookie: owner }, signal: AbortSignal.timeout(15000),
  });
  assert.equal(exportResponse.status, 200);
  assert.equal(exportResponse.headers.get('cache-control'), 'private, no-store');
  assert.equal(exportResponse.headers.get('content-disposition'), 'attachment; filename="escapade-budget.json"');
  const exported = await exportResponse.json();
  assert.equal(exported.version, 1);
  assert.equal(exported.period.limitMinor, '10000');
  assert.equal(exported.expenses.filter(row => row.amountMinor === '9007199254740993').length, 26);
  assert.ok(exported.expenses.some(row => row.commitmentId === linked.commitment.id));
  assert.ok(exported.commitments.some(row => row.id === linked.commitment.id));
  assert.ok(exported.expenses.every(row => !('operationId' in row) && !('periodId' in row)));
  assert.ok(exported.commitments.every(row => !('plannerSlotId' in row)));
  const editStart = Date.now() + 4 * 86_400_000;
  const original = { operationId: crypto.randomUUID(), title: 'Fixture edit source', timeZone: 'UTC',
    startsAt: new Date(editStart).toISOString(), endsAt: new Date(editStart + 3600_000).toISOString() };
  const revisionSlot = (await request(owner, 'POST', '/api/v1/planner/slots', 201, original)).slot;
  assert.equal(revisionSlot.revision, 0);
  const editPath = '/api/v1/planner/slots/' + revisionSlot.id;
  const edit = { ...original, expectedRevision: 0, operationId: crypto.randomUUID(), title: 'Fixture revised activity' };
  await request(other, 'PATCH', editPath, 404, edit);
  await request(owner, 'PATCH', editPath, 403, edit, { 'X-Escapade-Planner-Replay': '1' });
  await request(owner, 'PATCH', editPath, 413, oversizedJsonBody(16 * 1024));
  const edited = (await request(owner, 'PATCH', editPath, 200, edit)).slot;
  assert.equal(edited.revision, 1);
  assert.equal(edited.title, edit.title);
  assert.deepEqual((await request(owner, 'PATCH', editPath, 200, edit)).slot, edited);
  assert.equal((await request(owner, 'PATCH', editPath, 409, { ...edit, operationId: crypto.randomUUID() })).code, 'slot_stale');
  assert.equal((await request(owner, 'PATCH', editPath, 409, { ...edit, title: 'Changed retry' })).code, 'slot_stale');
  const occupied = { startsAt: original.endsAt, endsAt: new Date(editStart + 7200_000).toISOString() };
  await request(owner, 'POST', '/api/v1/planner/slots', 201, { ...original, ...occupied, operationId: crypto.randomUUID() });
  assert.equal((await request(owner, 'PATCH', editPath, 409, {
    ...edit, ...occupied, operationId: crypto.randomUUID(), expectedRevision: 1,
  })).code, 'slot_overlap');
  const observed = revision => ({ 'X-Escapade-Subject': users[0].id, 'X-Escapade-Slot-Revision': String(revision) });
  assert.equal((await request(owner, 'PUT', editPath + '/completion', 409, { completeOnly: true }, observed(0))).code, 'slot_stale');
  await request(owner, 'PUT', editPath + '/completion', 404, { completeOnly: true }, observed(1));
  assert.equal((await request(owner, 'DELETE', editPath, 409, undefined, observed(0))).code, 'slot_stale');
  await request(owner, 'DELETE', editPath, 400, undefined, observed(-1));
  await request(other, 'DELETE', editPath, 404, undefined, {
    'X-Escapade-Subject': users[1].id, 'X-Escapade-Slot-Revision': '1',
  });
  await request(owner, 'DELETE', editPath, 204, undefined, observed(1));
  await request(owner, 'DELETE', editPath, 204, undefined, observed(1));

  await stopApp();
  const modelRequests = [];
  const localModel = createServer(async (incoming, response) => {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    modelRequests.push({ path: incoming.url, method: incoming.method, body: Buffer.concat(chunks).toString('utf8') });
    response.setHeader('Content-Type', 'application/json');
    response.statusCode = modelRequests.length === 1 ? 200 : 503;
    response.end(JSON.stringify({ message: { content: 'Synthetic local model response' } }));
  });
  localModel.listen(0, '127.0.0.1');
  try {
    await once(localModel, 'listening');
    await startApp(undefined, undefined, undefined, undefined, undefined,
      'http://127.0.0.1:' + localModel.address().port);
    const boundOwner = { 'X-Escapade-Subject': users[0].id };
    const conversation = { message: 'Hello local model fixture' };
    const optedIn = { ...conversation, useLocalModel: true };
    assert.equal((await request(owner, 'POST', draftPath, 200, conversation, boundOwner)).provider, 'mock');
    assert.equal((await request(owner, 'POST', draftPath, 200, optedIn)).provider, 'mock');
    assert.equal((await request('', 'POST', draftPath, 200, optedIn)).provider, 'mock');
    await request(other, 'POST', draftPath, 403, optedIn, boundOwner);
    assert.equal((await request(owner, 'POST', draftPath, 200,
      { ...signedDraft, useLocalModel: true }, boundOwner)).provider, 'deterministic');
    assert.equal(modelRequests.length, 0);

    const result = await request(owner, 'POST', draftPath, 200, optedIn, boundOwner);
    assert.equal(result.provider, 'ollama');
    assert.equal(result.plan, 'Synthetic local model response');
    assert.equal(modelRequests.length, 1);
    assert.equal(modelRequests[0].path, '/api/chat');
    assert.equal(modelRequests[0].method, 'POST');
    assert.deepEqual(JSON.parse(modelRequests[0].body).messages.at(-1),
      { role: 'user', content: conversation.message });
    assert.equal((await request(owner, 'POST', draftPath, 200, optedIn, boundOwner)).provider, 'mock');
    assert.equal(modelRequests.length, 2);
  } finally {
    await stopApp();
    localModel.closeAllConnections();
    await new Promise(resolve => localModel.close(resolve));
  }
  if (process.env.ESCAPADE_MANUAL_BROWSER === 'true') {
    if (!process.stdin.isTTY) throw new Error('Manual browser mode requires an interactive terminal.');
    await startApp();
    console.log('Manual browser fixture ready at ' + origin + '. Sign in with http-fixture-1@example.test / fixture-password. Press Enter here to stop.');
    await new Promise(resolve => process.stdin.once('data', resolve));
  }
} finally {
  await stopApp();
  auth.closeAllConnections();
  await new Promise(resolve => auth.close(resolve));
}
