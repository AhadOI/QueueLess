import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createApp } from '../src/app';
import { attachSockets } from '../src/sockets';
import { prisma } from '../src/config/prisma';

const app = createApp();
let server: http.Server;
let baseUrl: string;

const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });

function waitForEvent<T = unknown>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for socket event "${event}"`)), timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

beforeAll(async () => {
  server = http.createServer(app);
  attachSockets(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

describe('QueueLess Backend Integration, Concurrency, Security & Real-Time', () => {
  let orgAToken = '';
  let orgAId = '';
  let orgASlug = '';
  let orgBToken = '';
  let orgBId = '';

  let staff1Token = '';
  let staff1MemberId = '';
  let staff1UserId = '';
  let staff2Token = '';
  let staff2UserId = '';

  let customer1Token = '';
  let customer2Token = '';
  let customer3Token = '';

  let serviceAId = '';
  let queueAId = '';
  let counter1Id = '';
  let counter2Id = '';

  // ---------------------------------------------------------------------------
  // 1. Authentication & Security
  // ---------------------------------------------------------------------------
  it('registers organisations, customers, rejects bad credentials, and never leaks password hashes', async () => {
    const orgA = await request(app)
      .post('/api/auth/register-organisation')
      .send({
        name: 'Admin Alpha',
        email: 'admin.a@test.local',
        password: 'Password123!',
        organisation: { name: 'Alpha Clinic', organisationType: 'HOSPITAL', city: 'Bengaluru' },
      })
      .expect(201);
    expect(orgA.body.success).toBe(true);
    expect(orgA.body.data.user.passwordHash).toBeUndefined();
    orgAToken = orgA.body.data.token;
    orgAId = orgA.body.data.organisation.id;
    orgASlug = orgA.body.data.organisation.slug;

    const orgB = await request(app)
      .post('/api/auth/register-organisation')
      .send({
        name: 'Admin Beta',
        email: 'admin.b@test.local',
        password: 'Password123!',
        organisation: { name: 'Beta Bank', organisationType: 'BANK', city: 'Mumbai' },
      })
      .expect(201);
    orgBToken = orgB.body.data.token;
    orgBId = orgB.body.data.organisation.id;

    // Customer registration + duplicate email rejection
    const c1 = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Customer One', email: 'c1@test.local', phone: '9999900001', password: 'Password123!' })
      .expect(201);
    customer1Token = c1.body.data.token;

    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Dup', email: 'c1@test.local', password: 'Password123!' })
      .expect(409);

    const c2 = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Customer Two', email: 'c2@test.local', password: 'Password123!' })
      .expect(201);
    customer2Token = c2.body.data.token;

    const c3 = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Customer Three', email: 'c3@test.local', password: 'Password123!' })
      .expect(201);
    customer3Token = c3.body.data.token;

    // Login & invalid credentials
    await request(app).post('/api/auth/login').send({ email: 'c1@test.local', password: 'wrong' }).expect(401);
    const loginOk = await request(app).post('/api/auth/login').send({ email: 'c1@test.local', password: 'Password123!' }).expect(200);
    expect(loginOk.body.data.user.email).toBe('c1@test.local');

    // Protected route check
    await request(app).get('/api/auth/me').expect(401);
    const me = await request(app).get('/api/auth/me').set(authHeader(customer1Token)).expect(200);
    expect(me.body.data.role).toBe('CUSTOMER');

    // Logout clears cookie
    const out = await request(app).post('/api/auth/logout').set(authHeader(customer1Token)).expect(200);
    expect(out.body.data.loggedOut).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // 2. Admin Setup & Role / Tenant Isolation
  // ---------------------------------------------------------------------------
  it('enforces RBAC and organisation data isolation', async () => {
    // Customer cannot create services or list staff
    await request(app)
      .post('/api/services')
      .set(authHeader(customer1Token))
      .send({ organisationId: orgAId, name: 'Hack', averageServiceTime: 5 })
      .expect(403);
    await request(app).get(`/api/staff?organisationId=${orgAId}`).set(authHeader(customer1Token)).expect(403);

    // Org B admin cannot create services or view analytics/staff of Org A
    await request(app)
      .post('/api/services')
      .set(authHeader(orgBToken))
      .send({ organisationId: orgAId, name: 'Cross-Tenant', averageServiceTime: 5 })
      .expect(403);
    await request(app).get(`/api/staff?organisationId=${orgAId}`).set(authHeader(orgBToken)).expect(403);
    await request(app).get(`/api/analytics/overview?organisationId=${orgAId}`).set(authHeader(orgBToken)).expect(403);

    // Invalid input rejected by Zod
    await request(app)
      .post('/api/services')
      .set(authHeader(orgAToken))
      .send({ organisationId: orgAId, name: 'X', averageServiceTime: -5 })
      .expect(400);

    // Org A admin creates service, queue, two staff members, and two counters
    const svc = await request(app)
      .post('/api/services')
      .set(authHeader(orgAToken))
      .send({ organisationId: orgAId, name: 'General OPD', averageServiceTime: 5, remoteJoiningEnabled: true, walkInEnabled: true })
      .expect(201);
    serviceAId = svc.body.data.id;

    const q = await request(app)
      .post('/api/queues')
      .set(authHeader(orgAToken))
      .send({ organisationId: orgAId, serviceId: serviceAId, name: 'General OPD Queue', tokenPrefix: 'A', maxCapacity: 25 })
      .expect(201);
    queueAId = q.body.data.id;

    const s1 = await request(app)
      .post('/api/staff')
      .set(authHeader(orgAToken))
      .send({ organisationId: orgAId, name: 'Op One', email: 'op1@test.local', password: 'Password123!', role: 'STAFF' })
      .expect(201);
    staff1MemberId = s1.body.data.id;
    staff1UserId = s1.body.data.userId;

    const s2 = await request(app)
      .post('/api/staff')
      .set(authHeader(orgAToken))
      .send({ organisationId: orgAId, name: 'Op Two', email: 'op2@test.local', password: 'Password123!', role: 'STAFF' })
      .expect(201);
    staff2UserId = s2.body.data.userId;

    const c1 = await request(app)
      .post('/api/counters')
      .set(authHeader(orgAToken))
      .send({ organisationId: orgAId, name: 'Counter 1', queueIds: [queueAId], staffUserIds: [staff1UserId] })
      .expect(201);
    counter1Id = c1.body.data.id;

    const c2 = await request(app)
      .post('/api/counters')
      .set(authHeader(orgAToken))
      .send({ organisationId: orgAId, name: 'Counter 2', queueIds: [queueAId], staffUserIds: [staff2UserId] })
      .expect(201);
    counter2Id = c2.body.data.id;

    staff1Token = (await request(app).post('/api/auth/login').send({ email: 'op1@test.local', password: 'Password123!' }).expect(200)).body.data.token;
    staff2Token = (await request(app).post('/api/auth/login').send({ email: 'op2@test.local', password: 'Password123!' }).expect(200)).body.data.token;

    // Staff 1 cannot open Counter 2 (not assigned to it)
    await request(app).post(`/api/counters/${counter2Id}/open`).set(authHeader(staff1Token)).expect(403);
    // Staff 1 opens Counter 1; Staff 2 opens Counter 2
    await request(app).post(`/api/counters/${counter1Id}/open`).set(authHeader(staff1Token)).expect(200);
    await request(app).post(`/api/counters/${counter2Id}/open`).set(authHeader(staff2Token)).expect(200);
    expect(orgBId).toBeTruthy();
  });

  // ---------------------------------------------------------------------------
  // 3. Queue Lifecycle, Edge Cases & State Transitions
  // ---------------------------------------------------------------------------
  it('handles closed/paused queues, duplicate joins, full token lifecycle, skip, cancel, and counter-close release', async () => {
    // Joining a CLOSED queue fails
    const closedRes = await request(app).post(`/api/queues/${queueAId}/join`).set(authHeader(customer1Token)).send({ joiningType: 'REMOTE' }).expect(409);
    expect(closedRes.body.error.code).toBe('QUEUE_CLOSED');

    // Open the queue
    await request(app).post(`/api/queues/${queueAId}/open`).set(authHeader(orgAToken)).expect(200);

    // Calling next on an empty queue returns 409 QUEUE_EMPTY
    const emptyRes = await request(app).post(`/api/counters/${counter1Id}/call-next`).set(authHeader(staff1Token)).expect(409);
    expect(emptyRes.body.error.code).toBe('QUEUE_EMPTY');

    // Customer 1 & Customer 2 join
    const t1 = (await request(app).post(`/api/queues/${queueAId}/join`).set(authHeader(customer1Token)).send({ joiningType: 'REMOTE' }).expect(201)).body.data;
    expect(t1.tokenNumber).toBe('A001');
    expect(t1.peopleAhead).toBe(0);

    // Duplicate join by Customer 1 rejected
    const dup = await request(app).post(`/api/queues/${queueAId}/join`).set(authHeader(customer1Token)).send({ joiningType: 'REMOTE' }).expect(409);
    expect(dup.body.error.code).toBe('ALREADY_IN_QUEUE');

    const t2 = (await request(app).post(`/api/queues/${queueAId}/join`).set(authHeader(customer2Token)).send({ joiningType: 'REMOTE' }).expect(201)).body.data;
    expect(t2.tokenNumber).toBe('A002');
    expect(t2.peopleAhead).toBe(1);

    // Pause blocks new joins
    await request(app).post(`/api/queues/${queueAId}/pause`).set(authHeader(orgAToken)).expect(200);
    await request(app).post(`/api/queues/${queueAId}/join`).set(authHeader(customer3Token)).send({ joiningType: 'REMOTE' }).expect(409);
    await request(app).post(`/api/queues/${queueAId}/resume`).set(authHeader(orgAToken)).expect(200);

    // Customer 3 joins and then cancels
    const t3 = (await request(app).post(`/api/queues/${queueAId}/join`).set(authHeader(customer3Token)).send({ joiningType: 'WALK_IN' }).expect(201)).body.data;
    expect(t3.tokenNumber).toBe('A003');
    await request(app).post(`/api/tokens/${t3.id}/cancel`).set(authHeader(customer3Token)).send({ reason: 'Changed mind' }).expect(200);
    // Cancelled token cannot be called
    await request(app).post(`/api/tokens/${t3.id}/call`).set(authHeader(staff1Token)).send({ counterId: counter1Id }).expect(409);

    // Staff 1 calls next → A001; recall; start serving; complete
    const called1 = (await request(app).post(`/api/counters/${counter1Id}/call-next`).set(authHeader(staff1Token)).expect(200)).body.data;
    expect(called1.tokenNumber).toBe('A001');
    expect(called1.status).toBe('CALLED');

    // Public display shows A001 and NEVER exposes customer name/email/phone
    const disp = (await request(app).get(`/api/display/${orgASlug}`).expect(200)).body.data;
    const serialized = JSON.stringify(disp);
    expect(serialized).toContain('A001');
    expect(serialized).not.toContain('Customer One');
    expect(serialized).not.toContain('c1@test.local');
    expect(serialized).not.toContain('9999900001');

    await request(app).post(`/api/tokens/${t1.id}/recall`).set(authHeader(staff1Token)).expect(200);
    await request(app).post(`/api/tokens/${t1.id}/start`).set(authHeader(staff1Token)).expect(200);
    await request(app).post(`/api/tokens/${t1.id}/complete`).set(authHeader(staff1Token)).expect(200);
    // Completed token cannot be served again
    await request(app).post(`/api/tokens/${t1.id}/start`).set(authHeader(staff1Token)).expect(409);

    // Staff 1 calls A002, then closes counter before starting → A002 returns to WAITING
    await request(app).post(`/api/counters/${counter1Id}/call-next`).set(authHeader(staff1Token)).expect(200);
    await request(app).post(`/api/counters/${counter1Id}/close`).set(authHeader(staff1Token)).expect(200);
    const afterClose = (await request(app).get(`/api/tokens/${t2.id}`).set(authHeader(customer2Token)).expect(200)).body.data;
    expect(afterClose.status).toBe('WAITING');

    // Reopen counter 1, call A002, skip, then recall skipped token directly and complete
    await request(app).post(`/api/counters/${counter1Id}/open`).set(authHeader(staff1Token)).expect(200);
    await request(app).post(`/api/counters/${counter1Id}/call-next`).set(authHeader(staff1Token)).expect(200);
    await request(app).post(`/api/tokens/${t2.id}/skip`).set(authHeader(staff1Token)).expect(200);
    await request(app).post(`/api/tokens/${t2.id}/call`).set(authHeader(staff1Token)).send({ counterId: counter1Id }).expect(200);
    await request(app).post(`/api/tokens/${t2.id}/start`).set(authHeader(staff1Token)).expect(200);
    await request(app).post(`/api/tokens/${t2.id}/complete`).set(authHeader(staff1Token)).expect(200);

    // Customer 1 received notifications
    const notifs = (await request(app).get('/api/notifications').set(authHeader(customer1Token)).expect(200)).body.data;
    expect(notifs.items.length).toBeGreaterThanOrEqual(3);
  });

  // ---------------------------------------------------------------------------
  // 4. Concurrency: Simultaneous Joins & Simultaneous Call-Next
  // ---------------------------------------------------------------------------
  it('prevents duplicate tokens under 15 concurrent joins and prevents double-claiming under concurrent call-next', async () => {
    // 15 walk-ins registered simultaneously into the same queue
    const joinPromises = Array.from({ length: 15 }, (_, i) =>
      request(app)
        .post(`/api/queues/${queueAId}/walk-in`)
        .set(authHeader(staff1Token))
        .send({ guestName: `Concurrent Visitor ${i + 1}` }),
    );
    const responses = await Promise.all(joinPromises);
    expect(responses.every((r) => r.status === 201)).toBe(true);
    const numbers = responses.map((r) => r.body.data.tokenNumber as string);
    expect(new Set(numbers).size).toBe(15);

    // Two staff counters call next at the EXACT same moment → must claim 2 DISTINCT tokens!
    const [call1, call2] = await Promise.all([
      request(app).post(`/api/counters/${counter1Id}/call-next`).set(authHeader(staff1Token)),
      request(app).post(`/api/counters/${counter2Id}/call-next`).set(authHeader(staff2Token)),
    ]);
    expect(call1.status).toBe(200);
    expect(call2.status).toBe(200);
    expect(call1.body.data.id).not.toBe(call2.body.data.id);
    expect(call1.body.data.tokenNumber).not.toBe(call2.body.data.tokenNumber);

    // Complete both so counters are free
    for (const [tokId, tok] of [
      [call1.body.data.id, staff1Token],
      [call2.body.data.id, staff2Token],
    ]) {
      await request(app).post(`/api/tokens/${tokId}/start`).set(authHeader(tok)).expect(200);
      await request(app).post(`/api/tokens/${tokId}/complete`).set(authHeader(tok)).expect(200);
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Real-Time Socket.IO Delivery & Room Authorisation
  // ---------------------------------------------------------------------------
  it('delivers live Socket.IO events to customer, staff, and public display while blocking unauthorised rooms', async () => {
    const anonSocket = ioClient(baseUrl, { transports: ['websocket'] });
    const custSocket = ioClient(baseUrl, { auth: { token: customer1Token }, transports: ['websocket'] });
    await Promise.all([waitForEvent(anonSocket, 'connect'), waitForEvent(custSocket, 'connect')]);

    // Anonymous socket cannot join private org room, CAN join public display room
    const denyOrg = await new Promise<{ ok: boolean }>((r) => anonSocket.emit('subscribe:organisation', orgAId, r));
    expect(denyOrg.ok).toBe(false);
    const allowDisp = await new Promise<{ ok: boolean }>((r) => anonSocket.emit('subscribe:display', orgASlug, r));
    expect(allowDisp.ok).toBe(true);

    // Customer joins queue room
    const allowQueue = await new Promise<{ ok: boolean }>((r) => custSocket.emit('subscribe:queue', queueAId, r));
    expect(allowQueue.ok).toBe(true);

    // Customer 1 joins queue, staff calls Customer 1 directly → both display:call & notification:new fire
    const joined = (await request(app).post(`/api/queues/${queueAId}/join`).set(authHeader(customer1Token)).send({ joiningType: 'REMOTE' }).expect(201)).body.data;
    const displayCallPromise = waitForEvent<{ tokenNumber: string; counterName: string }>(anonSocket, 'display:call');
    const custNotifPromise = waitForEvent<{ type: string; title: string }>(custSocket, 'notification:new');
    const queueUpdPromise = waitForEvent<{ queueId: string }>(custSocket, 'queue:updated');

    await request(app)
      .post(`/api/tokens/${joined.id}/call`)
      .set(authHeader(staff1Token))
      .send({ counterId: counter1Id })
      .expect(200);

    const [dispCall, custNotif, queueUpd] = await Promise.all([displayCallPromise, custNotifPromise, queueUpdPromise]);
    expect(dispCall.tokenNumber).toBe(joined.tokenNumber);
    expect(dispCall.counterName).toBe('Counter 1');
    expect(custNotif.type).toBe('TOKEN_CALLED');
    expect(queueUpd.queueId).toBe(queueAId);

    anonSocket.disconnect();
    custSocket.disconnect();
  });

  // ---------------------------------------------------------------------------
  // 6. Analytics & Staff Deactivation Revocation
  // ---------------------------------------------------------------------------
  it('computes real analytics from database records and immediately revokes deactivated staff', async () => {
    const ov = (await request(app).get(`/api/analytics/overview?organisationId=${orgAId}`).set(authHeader(orgAToken)).expect(200)).body.data;
    expect(ov.today.served).toBeGreaterThanOrEqual(4);

    const qa = (await request(app).get(`/api/analytics/queues?organisationId=${orgAId}`).set(authHeader(orgAToken)).expect(200)).body.data;
    expect(qa.byQueue[0].served).toBeGreaterThanOrEqual(4);

    // Deactivating Staff 1 immediately invalidates their existing JWT
    await request(app).delete(`/api/staff/${staff1MemberId}`).set(authHeader(orgAToken)).expect(200);
    await request(app).get('/api/counters/mine').set(authHeader(staff1Token)).expect(401);
  });
});
