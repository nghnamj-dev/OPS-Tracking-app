// Đồng bộ dữ liệu OPS Tracker giữa các thiết bị.
// Dữ liệu lưu trong Vercel Blob (kho riêng tư). Truy cập cần mật khẩu OPS_PASSWORD.
const crypto = require('crypto');
const FILE = 'ops-data.json';
const sha = s => crypto.createHash('sha256').update(String(s)).digest();

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pw = process.env.OPS_PASSWORD;
  if (!pw) return res.status(500).json({ error: 'OPS_PASSWORD chưa được cấu hình trên Vercel' });
  const key = req.headers['x-ops-key'] || '';
  if (!crypto.timingSafeEqual(sha(key), sha(pw))) {
    await new Promise(r => setTimeout(r, 800));
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method' });

  try {
    const { put, get } = await import('@vercel/blob');
    let S = { lots: {}, del: {} };
    const r = await get(FILE, { access: 'private', useCache: false });
    if (r && r.statusCode === 200) {
      S = JSON.parse(await new Response(r.stream).text());
      S.lots = S.lots || {};
      S.del = S.del || {};
    }

    let changed = false;
    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') b = JSON.parse(b);
      const up = Array.isArray(b && b.up) ? b.up.slice(0, 2000) : [];
      const rm = Array.isArray(b && b.rm) ? b.rm.slice(0, 2000) : [];
      for (const u of up) {
        if (!u || typeof u.id !== 'string') continue;
        const t = Number(u._t) || 0;
        if ((S.del[u.id] || 0) >= t) continue; // đã bị xóa sau lần sửa này
        const cur = S.lots[u.id];
        if (!cur || (Number(cur._t) || 0) <= t) { S.lots[u.id] = u; changed = true; }
      }
      const now = Date.now();
      for (const id of rm) {
        if (typeof id !== 'string') continue;
        if (S.lots[id]) delete S.lots[id];
        S.del[id] = now;
        changed = true;
      }
      for (const id of Object.keys(S.del)) if (now - S.del[id] > 90 * 864e5) { delete S.del[id]; changed = true; }
      if (changed) {
        await put(FILE, JSON.stringify(S), {
          access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json'
        });
      }
    }
    return res.status(200).json(S);
  } catch (e) {
    return res.status(500).json({ error: 'server', detail: String(e && e.message || e) });
  }
};
