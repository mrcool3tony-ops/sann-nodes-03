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

const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID || 'YOUR_PAYPAL_CLIENT_ID';
const PAYPAL_SECRET = process.env.PAYPAL_SECRET || 'YOUR_PAYPAL_SECRET';
const PAYPAL_ENV = process.env.PAYPAL_ENV || 'sandbox'; // palitan ng 'live' sa Render env vars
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
    checkout_url: '/subscribe',
    plans: { developer_pro_node: { price_usd: 99, price_php: 5700, billing: 'monthly' } },
    status: 'ONLINE'
  });
});

// Built-in PayPal Checkout Page para sa $99/mo Pro Node Tier
app.get('/subscribe', (req, res) => {
  res.send(`<!DOCTYPE html>
<html>
<head>
  <title>SANN NODES 03 - Pro Node Checkout</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    body { font-family: monospace; background: #0a0e14; color: #e6edf3; display: flex; justify-content: center; padding: 40px 20px; }
    .card { max-width: 440px; width: 100%; background: #161b22; border: 1px solid #30363d; border-radius: 10px; padding: 24px; }
    input { width: 100%; padding: 10px; margin: 8px 0 16px; background: #0d1117; border: 1px solid #30363d; color: #fff; border-radius: 6px; box-sizing: border-box; }
    .price { font-size: 28px; color: #3fb950; font-weight: bold; }
    #key-box { display: none; margin-top: 16px; padding: 12px; background: #0d1117; border: 1px solid #3fb950; border-radius: 6px; word-break: break-all; }
  </style>
  <script src="https://https://paypal.com/sdk/js?client-id=${PAYPAL_CLIENT_ID}https://paypal.com{PAYPAL_CLIENT_ID}&currency=USDcurrency=USD"></script>
</head>
<body>
  <div class="card">
    <h2>SANN NODES 03</h2>
    <p>Antipolo Core Nexus • Commercial AI & P2P Gateway</p>
    <div class="price">$99.00 USD / month</div>
    <p>Includes 24/7 Relay Access, API Key, & Priority Node Dispatch.</p>
    <label>Node Owner / Developer Name</label>
    <input id="owner" placeholder="e.g. Juan Dela Cruz" required />
    <label>Email Address</label>
    <input id="email" type="email" placeholder="dev@example.com" required />
    <div id="paypal-button-container"></div>
    <div id="key-box"></div>
  </div>
  <script>
    paypal.Buttons({
      createOrder: (data, actions) => {
        return actions.order.create({
          purchase_units: [{ description: 'SANN Nodes 03 Pro Node Tier ($99/mo)', amount: { value: '99.00' } }]
        });
      },
      onApprove: async (data, actions) => {
        const order = await actions.order.capture();
        const res = await fetch('/api/billing/paypal-verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: order.id,
            owner: document.getElementById('owner').value || order.payer.name.given_name,
            email: document.getElementById('email').value || order.payer.email_address
          })
        });
        const result = await res.json();
        const box = document.getElementById('key-box');
        box.style.display = 'block';
        box.innerHTML = result.apiKey
          ? '<strong>ACTIVATED! Save your API Key:</strong><br><br>' + result.apiKey
          : 'Error: ' + (result.error || 'Verification failed');
      }
    }).render('#paypal-button-container');
  </script>
</body>
</html>`);
});

// Verify PayPal Order server-side bago mag-issue ng API Key
app.post('/api/billing/paypal-verify', async (req, res) => {
  const { orderId, owner, email } = req.body;
  if (!orderId) return res.status(400).json({ error: 'orderId required' });

  try {
    const base = PAYPAL_ENV === 'live' ? 'https://https://paypal.com' : 'https://https://paypal.com';
    const auth = Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_SECRET}`).toString('base64');

    const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials'
    });
    const { access_token } = await tokenRes.json();

    const orderRes = await fetch(`${base}/v2/checkout/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${access_token}` }
    });
    const orderData = await orderRes.json();

    if (orderData.status !== 'COMPLETED') {
      return res.status(402).json({ error: 'PayPal payment not completed' });
    }

    const newKey = 'sann_live_' + crypto.randomBytes(16).toString('hex');
    apiKeys.set(newKey, { owner, email, tier: 'PRO_NODE', paypalOrderId: orderId, active: true });
    res.json({ status: 'ACTIVATED', apiKey: newKey, tier: 'PRO_NODE' });
  } catch (err) {
    res.status(500).json({ error: 'PayPal verification error: ' + err.message });
  }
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

app.post('/api/v1/relay', (req, res) => {
  const apiKey = req.headers['x-api-key'];
  const keyData = apiKeys.get(apiKey);
  if (!keyData || !keyData.active) {
    return res.status(402).json({ error: 'Payment Required: Subscribe at /subscribe ($99/mo)' });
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
server.listen(PORT, () => console.log(`SANN Node 03 PayPal Gateway running on port ${PORT}`));
