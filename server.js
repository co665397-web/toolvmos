const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
// API Key của bạn
const API_KEY = process.env.API_KEY || 'vinhgalam.com'; 
const DATA_FILE = path.join(__dirname, 'data.json');

// 1. CẤU HÌNH CORS - Xử lý triệt để lỗi Preflight
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Content-Type, X-Api-Key, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

// 2. MIDDLEWARE
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// 3. HÀM HỖ TRỢ
function load() { try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return []; } }
function save(d) { try { fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2)); } catch (e) { console.error(e); } }
function checkKey(req) { return (req.headers['x-api-key'] || req.query.key) === API_KEY; }

// 4. CÁC ROUTE API
// Nhận link từ tool
app.post('/api/links', (req, res) => {
    if (!checkKey(req)) return res.status(401).json({ error: 'Unauthorized' });
    const { link, time, expiryMs, email } = req.body || {};
    if (!link || typeof link !== 'string') return res.status(400).json({ error: 'Invalid link' });
    
    const data = load().filter(i => i.link !== link);
    data.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        link, time: time || 'Không xác định',
        expiryMs: Number(expiryMs) || 0,
        email: email || '',
        savedAt: new Date().toISOString()
    });
    save(data);
    console.log('[+] Đã nhận link mới:', link);
    res.json({ ok: true });
});

// Lấy danh sách link
app.get('/api/links', (req, res) => {
    if (!checkKey(req)) return res.status(401).json({ error: 'Unauthorized' });
    const now = Date.now();
    const data = load().filter(i => !i.expiryMs || i.expiryMs >= now);
    save(data);
    res.json(data.sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
});

// Xóa 1 link
app.delete('/api/links/:id', (req, res) => {
    if (!checkKey(req)) return res.status(401).json({ error: 'Unauthorized' });
    save(load().filter(i => i.id !== req.params.id));
    res.json({ ok: true });
});

app.get('/health', (_, res) => res.send('ok'));

app.listen(PORT, () => console.log(`Server chạy trên port ${PORT}`));
