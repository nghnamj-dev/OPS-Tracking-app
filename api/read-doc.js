// Đọc một chứng từ (ảnh/PDF) bằng Claude và trả về số liệu trích xuất.
// Cần biến môi trường: OPS_PASSWORD (mật khẩu app) và ANTHROPIC_API_KEY (khóa API Anthropic).
const crypto = require('crypto');
const sha = s => crypto.createHash('sha256').update(String(s)).digest();

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const VERSION = process.env.ANTHROPIC_VERSION || '2026-10-21';
const MIMES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const MAX_B64 = 4300000; // giới hạn body của Vercel Function là 4,5 MB

const S = ['string', 'null'];
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['loai', 'so_to_khai', 'so_bill', 'so_cont', 'quy_cach_cont', 'ten_hang', 'ten_cong_ty', 'ngay_to_khai', 'so_tien', 'nguoi_ban', 'ghi_chu'],
  properties: {
    loai: { type: 'string', enum: ['to_khai', 'do', 'hoa_don_eport', 'hoa_don_ha_rong', 'giay_ung_tien', 'khac'] },
    so_to_khai: { type: S }, so_bill: { type: S },
    so_cont: { type: 'array', items: { type: 'string' } },
    quy_cach_cont: { type: S }, ten_hang: { type: S }, ten_cong_ty: { type: S },
    ngay_to_khai: { type: S }, so_tien: { type: ['integer', 'null'] }, nguoi_ban: { type: S },
    ghi_chu: { type: 'string' }
  }
};

const PROMPT = `Đây là MỘT chứng từ trong bộ hồ sơ quyết toán một lô hàng xuất nhập khẩu tại Việt Nam. Hãy xác định loại chứng từ và trích xuất số liệu.

Loại chứng từ (trường loai):
- to_khai: tờ khai hải quan.
- do: lệnh giao hàng D/O (Delivery Order) của hãng tàu / đại lý.
- hoa_don_eport: hóa đơn hoặc biên lai thanh toán nâng hạ container qua Eport của cảng / cảng container.
- hoa_don_ha_rong: hóa đơn hoặc phiếu hạ rỗng (trả vỏ container) do nhà xe hoặc đơn vị vận tải phát hành.
- giay_ung_tien: giấy đề nghị ứng tiền.
- khac: không thuộc các loại trên.

Quy tắc bắt buộc:
- Chỉ lấy đúng những gì IN TRÊN chứng từ. Không suy đoán, không tự tính lại, không làm tròn. Không thấy hoặc không chắc thì để null (hoặc mảng rỗng) và ghi rõ vào ghi_chu.
- so_to_khai: số tờ khai hải quan, gồm 12 chữ số, chỉ ghi chữ số.
- so_bill: số vận đơn (B/L) đúng như in, viết hoa, bỏ khoảng trắng.
- so_cont: mọi số container trên chứng từ, mỗi số gồm 4 chữ cái + 7 chữ số (ví dụ STXU2042050), viết hoa, không khoảng trắng.
- quy_cach_cont: số lượng và loại cont dạng "1x20", "2x40" nếu chứng từ ghi rõ.
- ten_hang: tên hàng hóa ngắn gọn.
- ten_cong_ty: tên công ty nhập khẩu / khách hàng nếu có.
- ngay_to_khai: ngày đăng ký tờ khai dạng YYYY-MM-DD nếu là tờ khai.
- so_tien: với hóa đơn / biên lai là TỔNG SỐ TIỀN THANH TOÁN cuối cùng (đã gồm thuế nếu chứng từ ghi tổng thanh toán), số nguyên đồng Việt Nam, bỏ dấu chấm và phẩy phân cách. Không phải hóa đơn thì null.
- nguoi_ban: tên đơn vị phát hành hóa đơn (nhà xe, cảng...), nếu có.
- ghi_chu: một câu ngắn nêu điều chưa rõ, mờ hoặc nghi ngờ; nếu mọi thứ rõ ràng thì để chuỗi rỗng.`;

async function callClaude(apiKey, mime, data, withSchema, signal) {
  const block = mime === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: mime, data } }
    : { type: 'image', source: { type: 'base64', media_type: mime, data } };
  const text = withSchema ? PROMPT
    : PROMPT + '\n\nChỉ trả về MỘT đối tượng JSON duy nhất, không kèm chữ nào khác, với các khóa: ' + SCHEMA.required.join(', ') + '.';
  const body = { model: MODEL, max_tokens: 1500, messages: [{ role: 'user', content: [block, { type: 'text', text }] }] };
  if (withSchema) body.output_config = { format: { type: 'json_schema', schema: SCHEMA } };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': VERSION },
    body: JSON.stringify(body)
  });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, json: j };
}

function parseOut(j) {
  const t = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  try { return JSON.parse(t); } catch (e) {}
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
  return null;
}

function clean(x) {
  const notes = [];
  const str = v => (v === null || v === undefined || String(v).trim() === '') ? null : String(v).trim();
  const o = { loai: ['to_khai', 'do', 'hoa_don_eport', 'hoa_don_ha_rong', 'giay_ung_tien', 'khac'].includes(x.loai) ? x.loai : 'khac' };
  let tk = str(x.so_to_khai); if (tk) { tk = tk.replace(/\D/g, ''); if (tk.length < 11 || tk.length > 13) { notes.push('Số tờ khai đọc được không đủ 12 chữ số (' + tk + ')'); tk = null; } }
  o.so_to_khai = tk;
  const bl = str(x.so_bill); o.so_bill = bl ? bl.toUpperCase().replace(/\s+/g, '') : null;
  const conts = [];
  (Array.isArray(x.so_cont) ? x.so_cont : []).forEach(c => {
    const n = String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^[A-Z]{4}\d{7}$/.test(n)) { if (!conts.includes(n)) conts.push(n); } else if (n) notes.push('Số cont "' + c + '" sai định dạng, đã bỏ qua');
  });
  o.so_cont = conts;
  o.quy_cach_cont = str(x.quy_cach_cont); o.ten_hang = str(x.ten_hang); o.ten_cong_ty = str(x.ten_cong_ty);
  const nd = str(x.ngay_to_khai); o.ngay_to_khai = nd && /^\d{4}-\d{2}-\d{2}$/.test(nd) ? nd : null;
  const m = Number(x.so_tien); o.so_tien = Number.isFinite(m) && m >= 0 && x.so_tien !== null ? Math.round(m) : null;
  o.nguoi_ban = str(x.nguoi_ban);
  o.ghi_chu = [str(x.ghi_chu)].concat(notes).filter(Boolean).join('. ');
  return o;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pw = process.env.OPS_PASSWORD;
  if (!pw) return res.status(500).json({ error: 'config', message: 'OPS_PASSWORD chưa được cấu hình trên Vercel' });
  const key = req.headers['x-ops-key'] || '';
  if (!crypto.timingSafeEqual(sha(key), sha(pw))) {
    await new Promise(r => setTimeout(r, 800));
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'no_key', message: 'Chưa thêm ANTHROPIC_API_KEY trên Vercel nên chưa đọc được hóa đơn' });

  let b = req.body;
  try { if (typeof b === 'string') b = JSON.parse(b); } catch (e) { b = null; }
  if (!b || !MIMES.includes(b.mime) || typeof b.data !== 'string' || !b.data) return res.status(400).json({ error: 'bad_request', message: 'Chỉ nhận ảnh JPG/PNG/WebP hoặc PDF' });
  if (b.data.length > MAX_B64) return res.status(413).json({ error: 'too_large', message: 'File quá lớn (tối đa khoảng 3 MB), hãy chụp lại hoặc nén nhỏ hơn' });

  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 55000);
  try {
    let r = await callClaude(apiKey, b.mime, b.data, true, ctl.signal);
    if (r.status === 400 && !/credit|balance/i.test(JSON.stringify(r.json))) r = await callClaude(apiKey, b.mime, b.data, false, ctl.signal);
    if (r.status === 401 || r.status === 403) return res.status(502).json({ error: 'key_invalid', message: 'Khóa API Anthropic không hợp lệ hoặc chưa được cấp quyền' });
    if (r.status === 429 || r.status === 529) return res.status(503).json({ error: 'busy', message: 'Dịch vụ đang bận, thử lại sau ít phút' });
    if (r.status !== 200) {
      const msg = (r.json && r.json.error && r.json.error.message) || ('mã ' + r.status);
      return res.status(502).json({ error: 'upstream', message: 'Không đọc được chứng từ: ' + msg });
    }
    if (r.json.stop_reason === 'refusal') return res.status(502).json({ error: 'refusal', message: 'Claude từ chối đọc chứng từ này' });
    const out = parseOut(r.json);
    if (!out) return res.status(502).json({ error: 'parse', message: 'Không hiểu kết quả đọc, thử chụp rõ hơn' });
    return res.status(200).json(clean(out));
  } catch (e) {
    const timeout = e && e.name === 'AbortError';
    return res.status(502).json({ error: timeout ? 'timeout' : 'server', message: timeout ? 'Đọc quá lâu, thử lại' : 'Lỗi máy chủ khi đọc chứng từ' });
  } finally { clearTimeout(timer); }
};
