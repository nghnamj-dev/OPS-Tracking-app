# OPS Tracker

Ứng dụng web theo dõi lô hàng cho nhân viên OPS giao nhận (xuất nhập khẩu): bảng theo tháng, tick thông quan / khai Eport / quyết toán / hoàn thành, tạm ứng và số tiền quyết toán, nhập Excel, sao lưu JSON/CSV.

## Cấu trúc
- `index.html`: toàn bộ giao diện.
- `api/data.js`: máy chủ đồng bộ (Vercel Function), lưu dữ liệu vào Vercel Blob riêng tư.
- `package.json`: thư viện `@vercel/blob`.
- `qt.js`, `qt-template.js`: tạo file Word Giấy ứng tiền / thanh toán từ mẫu Morning Logistics (mẫu nhúng sẵn). Dùng nút "Xuất giấy quyết toán" ở tab Quyết toán trong form của lô.

## Cài đặt đồng bộ trên Vercel
1. Project Vercel → **Storage** → tạo **Blob** store, chọn chế độ **Private**, kết nối vào project (biến `BLOB_READ_WRITE_TOKEN` tự thêm).
2. Project → **Settings → Environment Variables** → thêm `OPS_PASSWORD` = mật khẩu bạn tự đặt (áp dụng cho Production).
3. **Redeploy** project.
4. Mở app, nhập mật khẩu một lần trên mỗi thiết bị.

Khi mở trong Claude (claude.ai), app dùng cơ sở dữ liệu của Claude thay cho `api/data.js`.
