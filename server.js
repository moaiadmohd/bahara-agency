require('dotenv').config();
const express = require('express');
const multer  = require('multer');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const axios   = require('axios');
const path    = require('path');
const fs      = require('fs');
const compression = require('compression');

const app  = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PATH  = process.env.ADMIN_PATH || 'bahara-admin-secure';
const JWT_SECRET  = process.env.JWT_SECRET || 'change-this-secret-key';
const PEXELS_KEY  = process.env.PEXELS_API_KEY || '';
const DATA_FILE   = path.join(__dirname, 'data', 'site.json');
const UPLOAD_DIR  = path.join(__dirname, 'uploads');

// ── ensure dirs ──────────────────────────────────────────
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(path.join(__dirname, 'data'))) fs.mkdirSync(path.join(__dirname, 'data'));

// ── middleware ────────────────────────────────────────────
app.use(compression());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use('/uploads', express.static(UPLOAD_DIR));
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));

// ── multer setup ──────────────────────────────────────────
const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const name = Date.now() + '-' + Math.random().toString(36).slice(2) + ext;
    cb(null, name);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: (parseInt(process.env.MAX_FILE_SIZE_MB) || 10) * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp|gif|svg/;
    cb(null, allowed.test(file.mimetype));
  }
});

// ── data helpers ──────────────────────────────────────────
function readData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8')); }
  catch { return {}; }
}
function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

// ── init admin password ───────────────────────────────────
(function initPassword() {
  const data = readData();
  if (!data.pw_hash) {
    const raw = process.env.ADMIN_PASSWORD || 'bahara2025';
    data.pw_hash = bcrypt.hashSync(raw, 10);
    writeData(data);
    console.log('✅ Admin password initialized');
  }
})();

// ── auth middleware ───────────────────────────────────────
function authGuard(req, res, next) {
  const token = req.headers['authorization']?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.admin = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// ════════════════════════════════════════════════════════════
//  PUBLIC API
// ════════════════════════════════════════════════════════════

// GET public site data (excludes pw_hash)
app.get('/api/site', (req, res) => {
  const data = readData();
  const { pw_hash, ...pub } = data;
  // Only return visible projects/services/clients
  if (pub.projects) pub.projects = pub.projects.filter(p => p.visible !== false);
  if (pub.services) pub.services = pub.services.filter(s => s.visible !== false);
  if (pub.clients)  pub.clients  = pub.clients.filter(c  => c.visible  !== false);
  if (pub.team)     pub.team     = pub.team.filter(t     => t.visible   !== false);
  res.json(pub);
});

// ════════════════════════════════════════════════════════════
//  ADMIN API
// ════════════════════════════════════════════════════════════

// POST login
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  const data = readData();
  if (!data.pw_hash || !bcrypt.compareSync(password, data.pw_hash))
    return res.status(401).json({ error: 'Wrong password' });
  const token = jwt.sign({ admin: true }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token });
});

// GET full site data (admin, includes hidden items)
app.get('/api/admin/site', authGuard, (req, res) => {
  const data = readData();
  const { pw_hash, ...rest } = data;
  res.json(rest);
});

// PUT full site update
app.put('/api/admin/site', authGuard, (req, res) => {
  const data = readData();
  const { pw_hash } = data;
  const updated = { ...req.body, pw_hash };
  writeData(updated);
  res.json({ ok: true });
});

// PATCH partial update (section by section)
app.patch('/api/admin/site/:section', authGuard, (req, res) => {
  const { section } = req.params;
  const data = readData();
  data[section] = req.body;
  writeData(data);
  res.json({ ok: true, section });
});

// ── LOGO upload ───────────────────────────────────────────
app.post('/api/admin/upload/logo', authGuard, upload.single('logo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file' });
  const url = `/uploads/${req.file.filename}`;
  const data = readData();
  data.g.logoUrl = url;
  writeData(data);
  res.json({ url });
});

// ── Image upload (project / client / team) ────────────────
app.post('/api/admin/upload/image', authGuard, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file' });
  res.json({ url: `/uploads/${req.file.filename}` });
});

// ── Multiple images upload ────────────────────────────────
app.post('/api/admin/upload/images', authGuard, upload.array('images', 50), (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: 'No files' });
  res.json({ urls: req.files.map(f => `/uploads/${f.filename}`) });
});

// ── Delete uploaded image ─────────────────────────────────
app.delete('/api/admin/upload/:filename', authGuard, (req, res) => {
  const filePath = path.join(UPLOAD_DIR, req.params.filename);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  res.json({ ok: true });
});

// ── PROJECTS CRUD ─────────────────────────────────────────
app.post('/api/admin/projects', authGuard, (req, res) => {
  const data = readData();
  const project = { id: Date.now(), visible: true, gallery: [], ...req.body };
  data.projects.unshift(project);
  writeData(data);
  res.json(project);
});

app.put('/api/admin/projects/:id', authGuard, (req, res) => {
  const data = readData();
  const idx = data.projects.findIndex(p => p.id == req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  data.projects[idx] = { ...data.projects[idx], ...req.body };
  writeData(data);
  res.json(data.projects[idx]);
});

app.patch('/api/admin/projects/:id/visibility', authGuard, (req, res) => {
  const data = readData();
  const p = data.projects.find(p => p.id == req.params.id);
  if (!p) return res.status(404).json({ error: 'Not found' });
  p.visible = req.body.visible;
  writeData(data);
  res.json({ ok: true });
});

app.delete('/api/admin/projects/:id', authGuard, (req, res) => {
  const data = readData();
  data.projects = data.projects.filter(p => p.id != req.params.id);
  writeData(data);
  res.json({ ok: true });
});

// ── SERVICES CRUD ─────────────────────────────────────────
app.post('/api/admin/services', authGuard, (req, res) => {
  const data = readData();
  const svc = { id: Date.now(), visible: true, ...req.body };
  data.services.push(svc);
  writeData(data);
  res.json(svc);
});
app.put('/api/admin/services/:id', authGuard, (req, res) => {
  const data = readData();
  const idx = data.services.findIndex(s => s.id == req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  data.services[idx] = { ...data.services[idx], ...req.body };
  writeData(data);
  res.json(data.services[idx]);
});
app.delete('/api/admin/services/:id', authGuard, (req, res) => {
  const data = readData();
  data.services = data.services.filter(s => s.id != req.params.id);
  writeData(data);
  res.json({ ok: true });
});

// ── CLIENTS CRUD ──────────────────────────────────────────
app.post('/api/admin/clients', authGuard, (req, res) => {
  const data = readData();
  const client = { id: Date.now(), visible: true, ...req.body };
  data.clients.push(client);
  writeData(data);
  res.json(client);
});
app.put('/api/admin/clients/:id', authGuard, (req, res) => {
  const data = readData();
  const idx = data.clients.findIndex(c => c.id == req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  data.clients[idx] = { ...data.clients[idx], ...req.body };
  writeData(data);
  res.json(data.clients[idx]);
});
app.delete('/api/admin/clients/:id', authGuard, (req, res) => {
  const data = readData();
  data.clients = data.clients.filter(c => c.id != req.params.id);
  writeData(data);
  res.json({ ok: true });
});

// ── TEAM CRUD ─────────────────────────────────────────────
app.post('/api/admin/team', authGuard, (req, res) => {
  const data = readData();
  if (!data.team) data.team = [];
  const member = { id: Date.now(), visible: true, ...req.body };
  data.team.push(member);
  writeData(data);
  res.json(member);
});
app.put('/api/admin/team/:id', authGuard, (req, res) => {
  const data = readData();
  const idx = (data.team || []).findIndex(m => m.id == req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  data.team[idx] = { ...data.team[idx], ...req.body };
  writeData(data);
  res.json(data.team[idx]);
});
app.delete('/api/admin/team/:id', authGuard, (req, res) => {
  const data = readData();
  data.team = (data.team || []).filter(m => m.id != req.params.id);
  writeData(data);
  res.json({ ok: true });
});

// ── Change password ───────────────────────────────────────
app.post('/api/admin/change-password', authGuard, (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 6)
    return res.status(400).json({ error: 'Password too short' });
  const data = readData();
  data.pw_hash = bcrypt.hashSync(newPassword, 10);
  writeData(data);
  res.json({ ok: true });
});

// ── Pexels image search ───────────────────────────────────
app.get('/api/admin/pexels', authGuard, async (req, res) => {
  const { q, page = 1, per_page = 20, orientation = 'landscape' } = req.query;
  if (!PEXELS_KEY) return res.status(503).json({ error: 'Pexels API key not configured. Add PEXELS_API_KEY to .env' });
  try {
    const r = await axios.get('https://api.pexels.com/v1/search', {
      params: { query: q, page, per_page, orientation },
      headers: { Authorization: PEXELS_KEY }
    });
    res.json(r.data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── Pexels download & save image to uploads ───────────────
app.post('/api/admin/pexels/save', authGuard, async (req, res) => {
  const { url } = req.body;
  try {
    const response = await axios.get(url, { responseType: 'arraybuffer' });
    const ext = url.split('.').pop().split('?')[0] || 'jpg';
    const filename = `pexels-${Date.now()}.${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), response.data);
    res.json({ url: `/uploads/${filename}` });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ════════════════════════════════════════════════════════════
//  SERVE PAGES
// ════════════════════════════════════════════════════════════

// Main website
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// Admin panel — hidden path from .env
app.get(`/${ADMIN_PATH}`, (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html')));
app.get(`/${ADMIN_PATH}/`, (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html')));

// Catch-all for SPA
app.get('*', (req, res) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🚢 البحارة Agency Server`);
  console.log(`   Site:  http://localhost:${PORT}`);
  console.log(`   Admin: http://localhost:${PORT}/${ADMIN_PATH}`);
  console.log(`\n`);
});
