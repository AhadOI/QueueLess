import { Router } from 'express';
import { asyncHandler as ah } from '../utils/asyncHandler';
import { authenticate, optionalAuth, requireRole } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { authLimiter, joinLimiter } from '../middleware/security';
import * as s from '../validators/schemas';
import * as authCtrl from '../controllers/auth.controller';
import * as orgCtrl from '../controllers/organisation.controller';
import * as svcCtrl from '../controllers/service.controller';
import * as queueCtrl from '../controllers/queue.controller';
import * as tokenCtrl from '../controllers/token.controller';
import * as counterCtrl from '../controllers/counter.controller';
import * as staffCtrl from '../controllers/staff.controller';
import * as analyticsCtrl from '../controllers/analytics.controller';
import * as notifCtrl from '../controllers/notification.controller';
import { prisma } from '../config/prisma';
import { ok } from '../utils/response';

export const apiRouter = Router();

// Health check (for deployment platforms like Render / Railway)
apiRouter.get(
  '/health',
  ah(async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    return ok(res, { status: 'ok', time: new Date().toISOString() });
  }),
);

// ---- Authentication ----
const auth = Router();
auth.post('/register', authLimiter, validate({ body: s.registerSchema }), ah(authCtrl.register));
auth.post('/register-organisation', authLimiter, validate({ body: s.registerOrgSchema }), ah(authCtrl.registerOrganisation));
auth.post('/login', authLimiter, validate({ body: s.loginSchema }), ah(authCtrl.login));
auth.post('/logout', optionalAuth, ah(authCtrl.logout));
auth.get('/session', optionalAuth, ah(authCtrl.session));
auth.get('/me', authenticate, ah(authCtrl.me));
auth.put('/me', authenticate, validate({ body: s.updateProfileSchema }), ah(authCtrl.updateProfile));
auth.post('/change-password', authenticate, validate({ body: s.changePasswordSchema }), ah(authCtrl.changePassword));
apiRouter.use('/auth', auth);

// ---- Organisations ----
const orgs = Router();
orgs.get('/', validate({ query: s.listOrgsQuery }), ah(orgCtrl.list));
orgs.get('/:id', ah(orgCtrl.getOne));
orgs.post('/', authenticate, validate({ body: s.createOrgSchema }), ah(orgCtrl.create));
orgs.put('/:id', authenticate, validate({ params: s.idParam, body: s.updateOrgSchema }), ah(orgCtrl.update));
orgs.delete('/:id', authenticate, validate({ params: s.idParam }), ah(orgCtrl.remove));
orgs.get('/:id/services', optionalAuth, ah(orgCtrl.listServices));
orgs.get('/:id/tokens', authenticate, validate({ params: s.idParam, query: s.listTokensQuery }), ah(orgCtrl.listTokens));
apiRouter.use('/organisations', orgs);

// ---- Public display screen (no auth, no PII) ----
apiRouter.get('/display/:slug', ah(orgCtrl.getDisplay));

// ---- Services ----
const services = Router();
services.post('/', authenticate, requireRole('ADMIN'), validate({ body: s.createServiceSchema }), ah(svcCtrl.create));
services.put('/:id', authenticate, requireRole('ADMIN'), validate({ params: s.idParam, body: s.updateServiceSchema }), ah(svcCtrl.update));
services.delete('/:id', authenticate, requireRole('ADMIN'), validate({ params: s.idParam }), ah(svcCtrl.remove));
apiRouter.use('/services', services);

// ---- Queues ----
const queues = Router();
queues.get('/', optionalAuth, ah(queueCtrl.list));
queues.get('/:id', validate({ params: s.idParam }), ah(queueCtrl.getOne));
queues.post('/', authenticate, requireRole('ADMIN'), validate({ body: s.createQueueSchema }), ah(queueCtrl.create));
queues.put('/:id', authenticate, requireRole('ADMIN'), validate({ params: s.idParam, body: s.updateQueueSchema }), ah(queueCtrl.update));
queues.delete('/:id', authenticate, requireRole('ADMIN'), validate({ params: s.idParam }), ah(queueCtrl.remove));
queues.post('/:id/open', authenticate, requireRole('ADMIN'), validate({ params: s.idParam }), ah(queueCtrl.open));
queues.post('/:id/pause', authenticate, requireRole('ADMIN'), validate({ params: s.idParam }), ah(queueCtrl.pause));
queues.post('/:id/resume', authenticate, requireRole('ADMIN'), validate({ params: s.idParam }), ah(queueCtrl.resume));
queues.post('/:id/close', authenticate, requireRole('ADMIN'), validate({ params: s.idParam, body: s.closeQueueSchema }), ah(queueCtrl.close));
queues.post('/:id/join', authenticate, joinLimiter, validate({ params: s.idParam, body: s.joinQueueSchema }), ah(queueCtrl.join));
queues.post('/:id/walk-in', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam, body: s.walkInSchema }), ah(queueCtrl.addWalkIn));
queues.get('/:id/tokens', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam, query: s.listTokensQuery }), ah(queueCtrl.listTokens));
apiRouter.use('/queues', queues);

// ---- Tokens ----
const tokens = Router();
tokens.get('/mine', authenticate, ah(tokenCtrl.mine));
tokens.get('/:id', authenticate, validate({ params: s.idParam }), ah(tokenCtrl.getOne));
tokens.get('/:id/position', authenticate, validate({ params: s.idParam }), ah(tokenCtrl.position));
tokens.post('/:id/call', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam, body: s.callTokenSchema }), ah(tokenCtrl.call));
tokens.post('/:id/recall', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(tokenCtrl.recall));
tokens.post('/:id/start', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(tokenCtrl.start));
tokens.post('/:id/complete', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(tokenCtrl.complete));
tokens.post('/:id/skip', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(tokenCtrl.skip));
tokens.post('/:id/no-show', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(tokenCtrl.noShow));
tokens.post('/:id/cancel', authenticate, validate({ params: s.idParam, body: s.cancelTokenSchema }), ah(tokenCtrl.cancel));
apiRouter.use('/tokens', tokens);

// ---- Counters ----
const counters = Router();
counters.get('/mine', authenticate, requireRole('STAFF', 'ADMIN'), ah(counterCtrl.mine));
counters.get('/', authenticate, requireRole('STAFF', 'ADMIN'), validate({ query: s.orgIdQuery }), ah(counterCtrl.list));
counters.get('/:id', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(counterCtrl.getOne));
counters.post('/', authenticate, requireRole('ADMIN'), validate({ body: s.createCounterSchema }), ah(counterCtrl.create));
counters.put('/:id', authenticate, requireRole('ADMIN'), validate({ params: s.idParam, body: s.updateCounterSchema }), ah(counterCtrl.update));
counters.post('/:id/open', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(counterCtrl.open));
counters.post('/:id/close', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(counterCtrl.close));
counters.post('/:id/call-next', authenticate, requireRole('STAFF', 'ADMIN'), validate({ params: s.idParam }), ah(counterCtrl.callNext));
apiRouter.use('/counters', counters);

// ---- Staff ----
const staff = Router();
staff.get('/', authenticate, requireRole('ADMIN'), validate({ query: s.orgIdQuery }), ah(staffCtrl.list));
staff.post('/', authenticate, requireRole('ADMIN'), validate({ body: s.createStaffSchema }), ah(staffCtrl.create));
staff.put('/:id', authenticate, requireRole('ADMIN'), validate({ params: s.idParam, body: s.updateStaffSchema }), ah(staffCtrl.update));
staff.delete('/:id', authenticate, requireRole('ADMIN'), validate({ params: s.idParam }), ah(staffCtrl.deactivate));
staff.get('/:id/activity', authenticate, requireRole('ADMIN'), validate({ params: s.idParam }), ah(staffCtrl.activity));
apiRouter.use('/staff', staff);

// ---- Analytics ----
const analytics = Router();
analytics.get('/overview', authenticate, requireRole('STAFF', 'ADMIN'), validate({ query: s.analyticsQuery }), ah(analyticsCtrl.overview));
analytics.get('/queues', authenticate, requireRole('ADMIN'), validate({ query: s.analyticsQuery }), ah(analyticsCtrl.queues));
analytics.get('/counters', authenticate, requireRole('ADMIN'), validate({ query: s.analyticsQuery }), ah(analyticsCtrl.counters));
apiRouter.use('/analytics', analytics);

// ---- Notifications ----
const notifications = Router();
notifications.get('/', authenticate, validate({ query: s.notificationsQuery }), ah(notifCtrl.list));
notifications.post('/read-all', authenticate, ah(notifCtrl.markAllRead));
notifications.post('/:id/read', authenticate, validate({ params: s.idParam }), ah(notifCtrl.markRead));
apiRouter.use('/notifications', notifications);
