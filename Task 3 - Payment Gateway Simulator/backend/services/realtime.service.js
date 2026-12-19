const clients = new Set();

const HEARTBEAT_INTERVAL_MS = 25000;
let heartbeatTimer = null;

const ensureHeartbeat = () => {
  if (heartbeatTimer) {
    return;
  }
  heartbeatTimer = setInterval(() => {
    for (const res of clients) {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clients.delete(res);
      }
    }
    if (clients.size === 0 && heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }, HEARTBEAT_INTERVAL_MS);

  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }
};

/**
 * Registers an Express SSE response stream for live Payment System updates.
 */
const registerClient = (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  clients.add(res);
  ensureHeartbeat();

  res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: new Date().toISOString() })}\n\n`);

  req.on('close', () => {
    clients.delete(res);
  });
};

/**
 * Broadcasts a real-time event to all connected SSE clients.
 */
const broadcast = (eventName, payload = {}) => {
  if (clients.size === 0) {
    return;
  }
  const message = `event: ${eventName}\ndata: ${JSON.stringify({
    ...payload,
    timestamp: new Date().toISOString()
  })}\n\n`;

  for (const res of clients) {
    try {
      res.write(message);
    } catch {
      clients.delete(res);
    }
  }
};

module.exports = {
  registerClient,
  broadcast
};
