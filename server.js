const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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

// --- GỬI THÔNG BÁO VỀ GMAIL (qua Google Apps Script) ---
function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// Các link đã báo mail (nhớ trong bộ nhớ, không bị ảnh hưởng khi xóa/hết hạn link)
const notified = new Set();

// Tạo mã nhận diện từ token trong link (nếu không có token thì dùng cả link)
function dedupKeyOf(link) {
    const m = String(link).match(/token=([\w-]+)/i);
    const base = m ? m[1].toUpperCase() : String(link).trim();
    return crypto.createHash('sha1').update(base).digest('hex');
}

async function notifyEmail({ link, time, expiryMs, email, dedupKey }) {
    const url = process.env.MAIL_WEBHOOK_URL;
    if (!url) {
        console.log('[mail] Chưa cấu hình MAIL_WEBHOOK_URL, bỏ qua');
        return;
    }
    try {
        const nowVN = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
        const hetHan = expiryMs > Date.now()
            ? new Date(expiryMs).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
            : 'Không rõ';
        const linkHtml = /^https?:\/\//i.test(link)
            ? `<a href="${esc(link)}">${esc(link)}</a>`
            : esc(link);

        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                secret: process.env.MAIL_SECRET,
                dedupKey,
                subject: '🔔 VMOS Share: có mã chia sẻ mới',
                html: `
                    <h3>Có liên kết chia sẻ mới được gửi vào web</h3>
                    <p><b>Link:</b> ${linkHtml}</p>
                    <p><b>Thời gian còn lại:</b> ${esc(time || 'Không xác định')}</p>
                    <p><b>Hết hạn lúc:</b> ${esc(hetHan)}</p>
                    <p><b>Tài khoản:</b> ${esc(email || 'Không có')}</p>
                    <p><b>Nhận lúc:</b> ${esc(nowVN)}</p>
                `
            }),
            signal: AbortSignal.timeout(20000)
        });
        const text = (await res.text()).trim();
        console.log('[mail] Kết quả:', text);
        // Gửi lỗi thật sự thì cho phép thử lại ở lần sau
        if (text !== 'ok' && text !== 'duplicate') notified.delete(dedupKey);
    } catch (e) {
        console.error('[mail] Gửi lỗi:', e.message);
        notified.delete(dedupKey);
    }
}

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

    // Gửi mail một lần duy nhất cho mỗi token
    const dedupKey = dedupKeyOf(link);
    if (!notified.has(dedupKey)) {
        notified.add(dedupKey);
        notifyEmail({ link, time, expiryMs: Number(expiryMs) || 0, email, dedupKey });
    }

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
