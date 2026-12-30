import http from 'http';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { createApp } from './app';
import { attachSockets } from './sockets';
import { expireStaleTokens } from './services/queueEngine.service';

const app = createApp();
const server = http.createServer(app);
const io = attachSockets(server);

// Clean up any leftover tokens from previous operating days on start and hourly.
expireStaleTokens().catch((err) => console.error('Initial stale-token cleanup failed:', err));
const sweep = setInterval(() => {
  expireStaleTokens().catch((err) => console.error('Stale-token sweep failed:', err));
}, 60 * 60 * 1000);
sweep.unref();

server.listen(env.PORT, '0.0.0.0', () => {
  console.log(`QueueLess API listening on port ${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}; shutting down cleanly…`);
  clearInterval(sweep);
  io.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
