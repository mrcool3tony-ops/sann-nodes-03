const express = require('express');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');

const app = express();
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const wsNodes = new Map();
const httpNodes = new Map();
const taskQueue = new Map();
const taskResults = new Map();

const apiKeys = new Map([
  ['sann_demo_free_001', { owner: 'Antipolo Master Node', tier: 'PRO_NODE', active: true }]
]);

const ADMIN_SECRET = process.env.ADMIN_SECRET || 'sann-antipolo-master-2026';

app.get('/', (req, res) => {
  const now = Date.now();
  const onlineHttp = [];
  for (const [id, info] of httpNodes.entries()) {
    if (now - info.lastSeen < 30000) onlineHttp.push(id);
  }
  res.json({
    network: 'SANN NODES 03 - Commercial AI & P2P Gateway',
    sector: 'Antipolo Core Nexus',
    active_nodes: Array.from(new Set([...wsNodes.keys(), ...onlineHttp])),
    plans: { developer: { price_usd: 99, price_php: 5700, billing: 'monthly' } },
    status: 'ONLINE'
  });
});

app.post('/api/node/poll', (req, res) => {
  const apiKey = req.headers['x-api-key'];
  const keyData = apiKeys.get(apiKey);
  if (!keyData || !keyData.active) return res.status(401).json({ error: 'Invalid API key' });

  const { nodeId } = req.body;
  if (!nodeId) return res.status(400).json({ error: 'nodeId required' });

  httpNodes.set(nodeId, { lastSeen: Date.now(), tier: keyData.tier });
  const tasks = taskQueue.get(nodeId) || [];
  taskQueue.set(nodeId, []);

  res.json({ status: 'ONLINE', nodeId, tier: keyData.tier, tasks });
});

app.post('/api/node/result', (req, res) => {
  const apiKey = req.headers['x-api-key'];
  const keyData = apiKeys.get(apiKey);
  if (!keyData || !keyData.active) return res.status(401).json({ error: 'Invalid API key' });

  const { taskId, nodeId, output } = req.body;
  if (!taskId) return res.status(400).json({ error: 'taskId required' });

  taskResults.set(taskId, { status: 'COMPLETED', nodeId, output, completedAt: new Date().toISOString() });
  res.json({ status: 'SAVED', taskId });
});

app.get('/api/v1/result/:taskId', (req, res) => {
  const record = taskResults.get(req.params.taskId);
  if (!record) return res.status(404).json({ status: 'PENDING_OR_NOT_FOUND' });
  res.json(record);
});

app.post('/api/billing/activate-node', (req, res) => {
  const { adminSecret, owner, email, tier = 'PRO_NODE', paymentRef } = req.body;
  if (adminSecret !== ADMIN_SECRET) return res.status(401).json({ error: 'Unauthorized' });

  const newKey = 'sann_live_' + crypto.randomBytes(16).toString('hex');
  apiKeys.set(newKey, { owner, email, tier, paymentRef: paymentRef || 'VERIFIED', active: true });
  res.json({ message: 'SANN Pro Node Activated', apiKey: newKey, tier });
});

app.post('/api/v1/relay', (req, res) => {
  const apiKey = req.headers['x-api-key'];
  const keyData = apiKeys.get(apiKey);
  if (!keyData || !keyData.active) {
    return res.status(402).json({ error: 'Payment Required: Valid SANN Node API Key needed ($99/mo)' });
  }

  const { targetNode, prompt, model = 'llama3.2' } = req.body;
  if (!targetNode || !prompt) return res.status(400).json({ error: 'targetNode and prompt required' });

  const taskId = 'task_' + crypto.randomBytes(6).toString('hex');
  taskResults.set(taskId, { status: 'QUEUED', targetNode, createdAt: new Date().toISOString() });

  if (httpNodes.has(targetNode)) {
    const q = taskQueue.get(targetNode) || [];
    q.push({ taskId, prompt, model });
    taskQueue.set(targetNode, q);
    return res.json({ status: 'QUEUED', taskId, check_result_at: `/api/v1/result/${taskId}` });
  }

  res.status(404).json({ error: 'Target desktop node is offline' });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`SANN Node 03 Commercial Gateway running on port ${PORT}`));
