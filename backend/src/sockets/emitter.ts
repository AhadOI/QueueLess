import type { Server } from 'socket.io';

/**
 * Thin real-time façade used by the service layer.
 *
 * Design choice: events are small "something changed" signals (plus non-
 * sensitive context). Clients react by re-fetching through the normal REST
 * endpoints, which enforce authentication and authorisation. This keeps
 * private data off broadcast channels and makes reconnection trivial: after a
 * reconnect, the client simply re-fetches.
 *
 * Rooms:
 *   user:<userId>   – private: that user's notifications & token changes
 *   org:<orgId>     – staff/admin members of an organisation only
 *   queue:<queueId> – anyone tracking a queue (no personal data is sent)
 *   display:<orgId> – public waiting-room screens (no personal data is sent)
 */
let io: Server | null = null;

export function setIO(server: Server | null) {
  io = server;
}

export const rooms = {
  user: (id: string) => `user:${id}`,
  org: (id: string) => `org:${id}`,
  queue: (id: string) => `queue:${id}`,
  display: (id: string) => `display:${id}`,
};

export function emitQueueChanged(organisationId: string, queueId: string, reason: string) {
  if (!io) return;
  const payload = { queueId, organisationId, reason, at: new Date().toISOString() };
  io.to(rooms.queue(queueId)).emit('queue:updated', payload);
  io.to(rooms.org(organisationId)).emit('org:updated', payload);
  io.to(rooms.display(organisationId)).emit('display:updated', payload);
}

export function emitOrgChanged(organisationId: string, reason: string) {
  if (!io) return;
  const payload = { organisationId, reason, at: new Date().toISOString() };
  io.to(rooms.org(organisationId)).emit('org:updated', payload);
  io.to(rooms.display(organisationId)).emit('display:updated', payload);
}

export function emitTokenChanged(customerId: string | null, tokenId: string, status: string) {
  if (!io || !customerId) return;
  io.to(rooms.user(customerId)).emit('token:updated', { tokenId, status, at: new Date().toISOString() });
}

export function emitNotification(userId: string, notification: unknown) {
  if (!io) return;
  io.to(rooms.user(userId)).emit('notification:new', notification);
}

/** Public announcement for display screens: token number + counter name only. */
export function emitDisplayCall(organisationId: string, data: { tokenNumber: string; counterName: string; recall?: boolean }) {
  if (!io) return;
  io.to(rooms.display(organisationId)).emit('display:call', { ...data, at: new Date().toISOString() });
}
