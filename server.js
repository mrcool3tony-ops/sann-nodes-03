const express = require('express');
const http = require('http');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const nodes = new Map();

app.get('/', (req, res) => {
  res.json({
    network: 'SANN NODES 03 - The Agentic Society',
    sector: 'Antipolo Core Nexus',
    active_nodes: Array.from(nodes.keys()),
    status: 'ONLINE'
  });
});

wss.on('connection', (ws) => {
  let nodeId = null;

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(raw);
      if (data.type === 'register' && data.nodeId) {
        nodeId = data.nodeId;
        nodes.set(nodeId, ws);
        console.log(`[NODE REGISTERED] ${nodeId}`);
        ws.send(JSON.stringify({ type: 'registered', nodeId, peers: Array.from(nodes.keys()) }));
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
server.listen(PORT, () => console.log(`SANN Node 03 Relay running on port ${PORT}`));
