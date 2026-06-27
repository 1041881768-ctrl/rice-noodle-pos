const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
let orders = [];
let nextNumber = 1;
let wss;

// Persist to file between restarts
const DATA_FILE = path.join(__dirname, '.orders.json');
try { if (fs.existsSync(DATA_FILE)) { const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8')); orders = d.orders || []; nextNumber = d.nextNumber || 1; } } catch(e) {}

function saveData() {
  try { fs.writeFileSync(DATA_FILE, JSON.stringify({ orders, nextNumber })); } catch(e) {}
}

function broadcast() {
  const msg = JSON.stringify({ type: 'orders', data: orders });
  wss.clients.forEach(c => {
    if (c.readyState === 1) c.send(msg);
  });
}

// REST API
app.get('/api/next-number', (req, res) => res.json({ nextNumber }));
app.get('/api/orders', (req, res) => res.json(orders));

app.post('/api/orders', (req, res) => {
  const { items } = req.body;
  if (!items || !items.length) return res.status(400).json({ error: 'no items' });
  const number = String(nextNumber++).padStart(3, '0');
  const order = {
    id: Date.now().toString(),
    number,
    items,
    status: 'waiting',
    createdAt: Date.now()
  };
  orders.push(order);
  saveData();
  broadcast();
  res.json(order);
});

app.put('/api/orders/:id', (req, res) => {
  const order = orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: 'not found' });
  if (req.body.status) order.status = req.body.status;
  if (req.body.items) order.items = req.body.items;
  saveData();
  broadcast();
  res.json(order);
});

app.delete('/api/orders', (req, res) => {
  orders = orders.filter(o => o.status === 'waiting');
  saveData();
  broadcast();
  res.json({ ok: true });
});

// Reset route (start fresh for new day)
app.post('/api/reset', (req, res) => {
  orders = [];
  nextNumber = 1;
  saveData();
  broadcast();
  res.json({ ok: true });
});

const server = http.createServer(app);
wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  console.log('Client connected');
  ws.send(JSON.stringify({ type: 'orders', data: orders }));
  ws.on('close', () => console.log('Client disconnected'));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('='.repeat(50));
  console.log('肠粉叫号系统已启动 :' + PORT);
  console.log('='.repeat(50));
});
