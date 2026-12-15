/* Tạo Giấy ứng tiền / thanh toán (mẫu Morning Logistics QR1-02/001) dạng .docx ngay trong trình duyệt.
   Số tiền lấy đúng theo dữ liệu truyền vào; không tự thêm, làm tròn hay thay đổi số tiền. */
(function (root) {
  var W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  var XML = 'http://www.w3.org/XML/1998/namespace';
  var D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

  function three(n, full) {
    var tr = Math.floor(n / 100), ch = Math.floor(n / 10) % 10, dv = n % 10, o = [];
    if (tr || full) o.push(D[tr] + ' trăm');
    if (ch > 1) {
      o.push(D[ch] + ' mươi');
      if (dv === 1) o.push('mốt'); else if (dv === 5) o.push('lăm'); else if (dv === 4) o.push('tư'); else if (dv) o.push(D[dv]);
    } else if (ch === 1) {
      o.push('mười');
      if (dv === 5) o.push('lăm'); else if (dv) o.push(D[dv]);
    } else if (dv) {
      if (tr || full) o.push('linh');
      o.push(D[dv]);
    }
    return o.join(' ');
  }
  function tienChu(n) {
    n = Math.floor(Number(n) || 0);
    if (n === 0) return 'Không đồng';
    var units = ['', ' nghìn', ' triệu', ' tỷ'], g = [], i;
    while (n) { g.push(n % 1000); n = Math.floor(n / 1000); }
    var parts = [];
    for (i = g.length - 1; i >= 0; i--) {
      if (g[i] === 0) continue;
      parts.push(three(g[i], i < g.length - 1) + units[i < 4 ? i : 3]);
    }
    var s = parts.join(' ').trim();
    return s.charAt(0).toUpperCase() + s.slice(1) + ' đồng';
  }
  function fmt(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

  function kids(el, name) {
    var out = [], c = el.firstChild;
    for (; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === name) out.push(c);
    return out;
  }
  function setRun(doc, r, text) {
    Array.prototype.slice.call(r.childNodes).forEach(function (k) {
      if (!(k.nodeType === 1 && k.localName === 'rPr')) r.removeChild(k);
    });
    String(text).split('\t').forEach(function (part, i) {
      if (i > 0) r.appendChild(doc.createElementNS(W, 'w:tab'));
      if (part !== '') {
        var t = doc.createElementNS(W, 'w:t');
        t.setAttributeNS(XML, 'xml:space', 'preserve');
        t.appendChild(doc.createTextNode(part));
        r.appendChild(t);
      }
    });
  }
  function setCell(doc, tc, text) {
    var p = kids(tc, 'p')[0], runs = kids(p, 'r');
    if (!runs.length) { var r = doc.createElementNS(W, 'w:r'); p.appendChild(r); runs = [r]; }
    setRun(doc, runs[0], text);
    for (var i = 1; i < runs.length; i++) setRun(doc, runs[i], '');
  }

  /* d: {ho_ten, ngay, khach, hang, to_khai, so_bill, so_luong, muc_dich, ghi_chu, ngay_thanh_toan,
         ung, dong:[{noi_dung, so_tien, tinh_tong}]}   -> Promise<Blob|Buffer> */
  function build(JSZip, DP, XS, tplB64, d, outType) {
    var dong = d.dong || [];
    if (dong.length > 21) return Promise.reject(new Error('Mẫu chỉ có 21 dòng chi phí, hiện có ' + dong.length));
    return JSZip.loadAsync(tplB64, { base64: true }).then(function (zip) {
      return zip.file('word/document.xml').async('string').then(function (xml) {
        var doc = new DP().parseFromString(xml, 'application/xml');
        var body = doc.getElementsByTagNameNS(W, 'body')[0];
        var P = kids(body, 'p'), T = kids(body, 'tbl')[0];
        var R = function (i) { return kids(P[i], 'r'); };
        var tong = 0;
        dong.forEach(function (x) {
          if (x.so_tien !== null && x.so_tien !== undefined && x.so_tien !== '' && x.tinh_tong !== false) tong += Math.round(Number(x.so_tien));
        });
        var ung = Math.round(Number(d.ung) || 0);

        // Trang 1: GIẤY ỨNG TIỀN
        setRun(doc, R(2)[0], 'Họ và tên: ' + d.ho_ten + '\t');
        setRun(doc, R(3)[1], d.ngay);
        setRun(doc, R(4)[1], d.khach + ' (' + d.hang);
        setRun(doc, R(5)[1], d.to_khai);
        setRun(doc, R(6)[2], d.so_bill);
        setRun(doc, R(7)[0], 'Số lượng: ' + d.so_luong); setRun(doc, R(7)[1], '');
        setRun(doc, R(9)[0], 'Mục đích ứng tiền: ' + (d.muc_dich || 'Làm hàng') + '\t\t\t');
        var soTien = tong > 0 ? tong : ung;
        if (soTien > 0) {
          setRun(doc, R(10)[0], 'Số tiền: ' + fmt(soTien) + '\t');
          setRun(doc, R(11)[2], ' ' + tienChu(soTien) + '\t');
        }
        if (d.ghi_chu) setRun(doc, R(17)[2], d.ghi_chu + '\t');

        // Trang 2: THANH TOÁN
        setRun(doc, R(19)[1], d.ngay_thanh_toan || d.ngay); setRun(doc, R(19)[2], '\t');
        setRun(doc, R(20)[1], d.khach + '( ' + (d.hang_ngan || d.hang));
        setRun(doc, R(20)[3], d.to_khai);

        var rows = kids(T, 'tr');
        for (var i = 0; i < 21; i++) {
          var tcs = kids(rows[i + 1], 'tc');
          if (i < dong.length) {
            setCell(doc, tcs[1], dong[i].noi_dung);
            var st = dong[i].so_tien;
            setCell(doc, tcs[2], dong[i].hien ? String(dong[i].hien) : ((st === null || st === undefined || st === '') ? '' : fmt(st)));
          } else { setCell(doc, tcs[1], ''); setCell(doc, tcs[2], ''); }
        }
        var last = kids(rows[22], 'tc'); setCell(doc, last[last.length - 1], fmt(tong));

        var hoan = Math.max(ung - tong, 0), them = Math.max(tong - ung, 0);
        setRun(doc, R(21)[3], ung ? ' ' + fmt(ung) : ' ________________');
        setRun(doc, R(22)[3], hoan ? ' ' + fmt(hoan) : ' ________________');
        setRun(doc, R(23)[4], (them && ung) ? fmt(them) : '________________');

        var ser = new XS().serializeToString(doc).replace(/^\s*<\?xml[^>]*\?>\s*/, '');
        var out = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + ser;
        zip.file('word/document.xml', out);
        return zip.generateAsync({
          type: outType || 'blob', compression: 'DEFLATE',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        }).then(function (file) { return { file: file, tong: tong, ung: ung, hoan: hoan, them: them }; });
      });
    });
  }

  root.QT = { tienChu: tienChu, fmt: fmt, build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.QT;
})(typeof window !== 'undefined' ? window : globalThis);
