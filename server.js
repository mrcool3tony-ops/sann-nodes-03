const express = require('express');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');

const app = express();
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const nodes = new Map();
const apiKeys = new Map([
  ['sann_demo_free_001', { owner: 'Antipolo Test Node', tier: 'FREE', rateLimit: 60, active: true }]
]);

const ADMIN_SECRET = process.env.ADMIN_SECRET || 'sann-antipolo-master-2026';

app.get('/', (req, res) => {
  res.json({
    network: 'SANN NODES 03 - Commercial AI & P2P Gateway',
    sector: 'Antipolo Core Nexus',
    active_nodes: Array.from(nodes.keys()),
    plans: {
      developer: { price_usd: 99, price_php: 5700, billing: 'monthly' }
    },
    status: 'ONLINE'
  });
});

// Endpoint para mag-generate ng paid API Key (puwedeng ikonekta sa PayMongo/Stripe webhook)
app.post('/api/billing/activate-node', (req, res) => {
  const { adminSecret, owner, email, tier = 'PRO_NODE', paymentRef } = req.body;
  if (adminSecret !== ADMIN_SECRET) {
    return res.status(401).json({ error: 'Unauthorized gateway admin' });
  }

  const newKey = 'sann_live_' + crypto.randomBytes(16).toString('hex');
  apiKeys.set(newKey, {
    owner,
    email,
    tier,
    paymentRef: paymentRef || 'MANUAL_VERIFIED',
    activatedAt: new Date().toISOString(),
    active: true
  });

  res.json({
    message: 'SANN Pro Node Activated',
    apiKey: newKey,
    tier
  });
});

// Protected AI / Orchestrator Gateway Endpoint
app.post('/api/v1/relay', (req, res) => {
  const apiKey = req.headers['x-api-key'];
  const keyData = apiKeys.get(apiKey);

  if (!keyData || !keyData.active) {
    return res.status(402).json({
      error: 'Payment Required: Valid SANN Node API Key needed ($99/mo Pro Tier)',
      upgrade_info: 'Contact Antipolo Core Nexus or complete checkout to receive your x-api-key.'
    });
  }

  const { targetNode, task } = req.body;
  if (!targetNode || !nodes.has(targetNode)) {
    return res.status(404).json({ error: 'Target desktop node is offline', online_nodes: Array.from(nodes.keys()) });
  }

  nodes.get(targetNode).send(JSON.stringify({
    type: 'paid_task',
    from: keyData.owner,
    tier: keyData.tier,
    task
  }));

  res.json({ status: 'DISPATCHED', targetNode, tier: keyData.tier });
});

// WebSocket P2P Handshake (Requires valid API Key)
wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const apiKey = url.searchParams.get('key');
  const keyData = apiKeys.get(apiKey);

  if (!keyData || !keyData.active) {
    ws.send(JSON.stringify({ error: 'Invalid or unpaid API key' }));
    return ws.close(1008, 'Unauthorized');
  }

  let nodeId = null;

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(raw);
      if (data.type === 'register' && data.nodeId) {
        nodeId = data.nodeId;
        nodes.set(nodeId, ws);
        console.log(`[NODE ONLINE] ${nodeId} (${keyData.tier})`);
        ws.send(JSON.stringify({ type: 'registered', nodeId, tier: keyData.tier, peers: Array.from(nodes.keys()) }));
      } else if (data.target && nodes.has(data.target)) {
        nodes.get(data.target).send(JSON.stringify({ from: nodeId, payload: data.payload }));
      }
    } catch (err) {
      ws.send(JSON.stringify({ error: 'Invalid JSON payload' }));
    }
  });

  ws.on('close', () => {
    if (nodeId) {
      nodes.delete(nodeId);
      console.log(`[NODE OFFLINE] ${nodeId}`);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`SANN Node 03 Commercial Gateway running on port ${PORT}`));
