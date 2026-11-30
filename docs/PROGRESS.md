# Tiến độ triển khai InternalManagement PWA

Cập nhật lần cuối: 30/11/2026 (Asia/Ho_Chi_Minh)  
Trạng thái: Đã đóng gói Docker/Railway + đồng bộ bộ icon chữ M với bản desktop InternalManagement, chuẩn bị đẩy lên GitHub và kiểm tra môi trường Railway.

---

## 1. Tổng quan trạng thái các phân hệ

| Phân hệ | Trạng thái | Chi tiết đã hoàn thành | Phần còn lại / Lưu ý |
| --- | --- | --- | --- |
| **Nền tảng PWA & BFF** | Hoàn thành | React 19 + TypeScript + Vite 6 + `vite-plugin-pwa` (SW chỉ cache app shell tĩnh, `NetworkOnly` cho `/bff/*`); Fastify 5 BFF (`server/`) với cookie mã hóa AES-256-GCM `HttpOnly`/`SameSite`, chống CSRF Origin, `Cache-Control: no-store`, single-flight refresh token rotation chống race nhiều tab. | Chưa viết `Dockerfile`, chưa cấu hình CI và chưa dựng staging trên Railway. |
| **01 · Đăng nhập & Trang chủ** | Hoàn thành cơ bản | `LoginPage` chuẩn mobile-first (16px input chống auto-zoom iOS, hiện/ẩn mật khẩu); **Đăng nhập Vân tay / Face ID / Windows Hello (WebAuthn ES256/RS256)** xác minh mật mã học phía BFF (challenge 1 lần, `rpIdHash`, cờ `UP+UV`, chống rollback `signCount`, đồng bộ xoay vòng refresh token, tách **Khóa nhanh phiên** với **Đăng xuất hoàn toàn**); `HomePage` (4 KPI nhanh, danh sách học viên cần thu/quá hạn nợ, lớp mới mở); `AccountPage` (quyền từ `/auth/me`, bật/tắt sinh trắc học). | Chưa có đổi mật khẩu trực tiếp trên PWA và tìm nhanh toàn cục. |
| **02 · Học viên & ghi danh** | Hoàn thành cốt lõi + Figma `02-V2` | Đã tinh gọn bộ 3 màn hình **`02-V2`** trên Figma (node `41:268`); `StudentsPage` (tìm kiếm, lọc 6 trạng thái + học thử, nút `+ Lớp` trực tiếp); `EnrollStudentPage` (form gọn 1 trang 3 card, 6 trạng thái API `0..5`, nút nhanh `0 ₫ / 50% / 100%`, tính `Phải thu`/`Còn nợ` tức thời, tạo nhanh lớp/khóa không mất nháp, **Chọn học viên cũ** ghi danh nhiều lớp giữ mã `CSCA-xxx` và khóa chọn lớp trùng, **Chuyển học thử → lớp chính thức**, bottom sheet xác nhận lưu); `StudentDetailPage` (hồ sơ, các lớp khác cùng mã, sửa hồ sơ/giảm giá, xóa khỏi lớp tách bạch với hủy công nợ). | Backend chưa có `ExamYear`/`ExamMonth` (đang dùng `Batch` đúng theo DB) và chưa có idempotency cho lệnh ghi danh ban đầu. |
| **03 · Khóa học & lớp** | Hoàn thành cốt lõi | `ClassesPage` (tìm kiếm, 3 tab segmented **`LIVE / Record / Học thử`** sắp mới tạo lên đầu, tạo nhanh lớp/khóa tuân thủ quy tắc LIVE/Record/Học thử); `ClassDetailPage` (tổng quan tài chính lớp, giảng viên, nguồn học liệu Record, 3 tab con **Học viên / Buổi học / Lịch tuần**, tạo buổi, sinh buổi tự động từ lịch tuần, hủy buổi có lý do + dồn giáo trình/kéo dài khóa, thêm/xóa lịch tuần tôn trọng lịch nguồn LMS chỉ đọc); `SessionAttendancePage` (điểm danh 1 chạm `Có mặt / Muộn / Vắng / Có phép` + đánh dấu Có mặt hàng loạt). | Chưa có màn quản lý phòng học (classrooms), sửa/xóa lớp trực tiếp từ chi tiết lớp, gán/gỡ giáo viên lớp và báo cáo hòa vốn lớp. |
| **05 · Học phí & phiếu thu** | Hoàn thành thao tác cốt lõi | `ReceivableActionSheet` tích hợp trên `StudentDetailPage`: **Thu thêm**, **Hoàn tiền** (dùng đúng `paidAmount` thu ròng từ API, **không trừ lặp `refundedAmount`**), **Hẹn trả nợ**, **Hủy công nợ** (chặn hủy khi thu ròng > 0 kèm nút chuyển sang Hoàn tiền). Mọi thao tác thu/hoàn có **`IdempotencyKey` ổn định**, bước xác nhận 2 tầng, chặn ngày tương lai và khóa nút chống gửi trùng. | Backend chưa có endpoint đọc lịch sử phiếu thu/hoàn chi tiết theo học viên (cần bổ sung ở repo `InternalManagement` nếu muốn hiển thị danh sách chứng từ chi tiết). |
| **06 · Tài chính & báo cáo** | Hoàn thành cốt lõi | `FinancePage` (lazy-loaded chunk riêng `6.90 kB` gzip) với 4 tab **`Báo cáo · Thu / Chi · Giáo viên · Audit`**: chọn kỳ (`Tháng này / Quý này / Năm nay`), 4 KPI quỹ/công nợ/công GV/dự báo, tổng hợp minh bạch theo mảng (`TECHNOLOGY_EDUCATION`, `FASHION` ghi nhãn rõ, `Tổng toàn công ty`, cảnh báo chưa phân loại BU), dòng tiền theo tháng, kế hoạch thu/chi (`Thêm / Ghi sổ / Hủy`), thẻ số dư quỹ & ghi phiếu Thu/Chi (`FinanceActionSheet`), công giáo viên CSCA (`Trả công` có cấn trừ tạm ứng, `Tạm ứng`, `Hoàn ứng`) và tra cứu Audit Trail. | Chưa có tạo/điều chỉnh quỹ tiền mặt, tạo khoản mục thu/chi mới, xuất Excel/CSV trên di động. |
| **04 · Giáo viên & nhân sự** | Chưa triển khai | — | Danh bạ nhân viên/giáo viên, tạo/sửa hồ sơ (xử lý quy tắc thiếu email), gán/sửa/gỡ giáo viên vào lớp CSCA. |
| **07 · Lương HR & chấm công** | Chưa triển khai | — | Kỳ lương, đầu việc, thưởng/phạt, duyệt/trả/công bố và phiếu lương cá nhân theo `PayrollViewAll` / `PayrollViewPersonal`. |
| **08 · EdTech, Interview & Nội bộ** | Chưa triển khai | — | Khách/gói Interview, ngân hàng câu hỏi, khách/subscription EdTech (chỉ đọc), khách/tài liệu nội bộ. |
| **09 · Hệ thống & đồng bộ LMS** | Chưa triển khai | — | Mapping khóa LMS, outbox/retry, lịch sử chạy sync, dead letter, đổi mật khẩu. |
| **Triển khai & Staging Railway** | Đã đóng gói Docker/Railway | Đã tạo `Dockerfile` (multi-stage Node 22), `.dockerignore`, `railway.json` (healthcheck `/health`), bộ icon PNG/ICO chữ **M** đồng bộ với shortcut desktop InternalManagement (`favicon.ico`, `apple-touch-icon.png`, `icon-192/512.png`, `icon-maskable-192/512.png`); đã kiểm tra **read-only** Railway CLI (`5.58.0`) và PostgreSQL production (`106` bảng, migration mới nhất `20261122165746_AddEdTechAndFinancePerformanceIndexes`, khớp hoàn toàn DTO PWA). | Chưa tạo staging environment/DB riêng và chưa mở service `internal-management-pwa` trên Railway. |

---

## 2. Cấu trúc mã nguồn hiện tại

- **Fastify BFF (`server/`):**
  - `server/config.ts` — cấu hình cổng, `API_INTERNAL_URL`, khóa mã hóa cookie phiên & sinh trắc học.
  - `server/session.ts` — mã hóa/giải mã AES-256-GCM cookie `HttpOnly` & bộ nhớ `accessToken` + single-flight refresh rotation.
  - `server/webauthn.ts` — giải mã CBOR/COSE (ES256/RS256), xác minh WebAuthn `register` & `login` bằng `node:crypto`.
  - `server/app.ts` — allowlist route BFF cho Auth, WebAuthn, CSCA (học viên, lớp, lịch, buổi, điểm danh), EdTech (khóa học) và Finance (workspace, overview, ledger, receivables, teacher costs, planned movements, audit).
- **Frontend PWA (`src/`):**
  - `src/styles/tokens.css`, `src/styles/global.css` — hệ màu `MOLY / Semantic` chuẩn Figma, layout mobile-first (`max-width: 430px`, input `16px`, safe-area).
  - `src/types/api.ts`, `src/lib/apiClient.ts`, `src/lib/tuition.ts`, `src/lib/webauthn.ts`, `src/context/AuthContext.tsx`.
  - **Pages:** `LoginPage`, `HomePage`, `StudentsPage`, `EnrollStudentPage`, `StudentDetailPage`, `ClassesPage`, `ClassDetailPage`, `SessionAttendancePage`, `FinancePage` (lazy), `AccountPage`.
  - **Components:** `BottomNav` (5 tab), `OfflineBanner`, `StatusBadge`, `ConfirmEnrollSheet`, `QuickCreateClassSheet`, `ReceivableActionSheet`, `FinanceActionSheet`.

---

## 3. Kết quả kiểm thử đã xác minh (30/11/2026)

- `npm.cmd run typecheck` (client + server): **Pass (0 lỗi)**.
- `npm.cmd test` (Vitest): **6/6 file test, 19/19 test pass**:
  - `src/lib/tuition.test.ts` (8 tests): công thức học phí/giảm giá/học thử, 6 trạng thái, validation, phân nhóm `LIVE/Record/Học thử`, gom hồ sơ nhiều lớp, thu ròng không trừ lặp `refundedAmount`.
  - `server/app.test.ts` (6 tests): cookie `HttpOnly` mã hóa, chặn CSRF `403`, single-flight refresh rotation, luồng mật mã học WebAuthn ES256 (đăng ký → khóa phiên → mở khóa → chống replay → đăng xuất sạch), proxy công nợ/thu/hủy, proxy buổi học/điểm danh, proxy tài chính/giáo viên.
  - `src/pages/EnrollStudentPage.test.tsx` (2 tests): ghi danh mới + giảm giá + 50% + xác nhận, và ghi danh dùng lại hồ sơ cũ sang lớp thứ 2 giữ mã `CSCA-042`.
  - `src/pages/StudentDetailPage.test.tsx` (1 test): chặn hủy khi thu ròng > 0, chuyển sang Hoàn tiền đúng số thu ròng, thu thêm có `IdempotencyKey`.
  - `src/pages/SessionAttendancePage.test.tsx` (1 test): điểm danh 1 chạm và cập nhật bộ đếm tức thời.
  - `src/pages/FinancePage.test.tsx` (1 test): hiển thị minh bạch mảng Công nghệ & Giáo dục / Thời trang / Tổng công ty và trả công giáo viên có xác nhận + `IdempotencyKey`.
- `npm.cmd run build`: **Pass** (`dist/sw.js`, `dist/manifest.webmanifest`, `dist-server/`, chunk `FinancePage` tách riêng `6.90 kB` gzip).

---

## 4. Cách chạy local hiện tại

```powershell
# Terminal 1 — Fastify BFF (trỏ API local hoặc API staging/Railway)
$env:API_INTERNAL_URL="http://127.0.0.1:59724"
npm.cmd run dev:bff

# Terminal 2 — Vite PWA dev server (hỗ trợ cả localhost và mạng LAN)
npm.cmd run dev
```

- Mở trên máy tính: `http://localhost:5173` (hỗ trợ test WebAuthn Windows Hello / Touch ID).
- WebAuthn Face ID / Vân tay trên điện thoại thật và cài PWA yêu cầu **HTTPS** (sẽ hoạt động khi deploy staging/production trên Railway).

---

## 5. Thứ tự việc làm tiếp theo

1. Code phân hệ **`04 · Giáo viên & nhân sự`** (danh bạ nhân viên, tạo/sửa hồ sơ, gán/sửa/gỡ giảng viên & trợ giảng trong lớp CSCA).
2. Code phân hệ **`07 · Lương HR & chấm công`** (kỳ lương, công/thưởng phạt, duyệt/trả/công bố, phiếu lương cá nhân theo đúng quyền).
3. Code phân hệ **`08 · EdTech & Interview & Nội bộ`** và **`09 · Hệ thống & đồng bộ LMS`**.
4. Bổ sung các API còn thiếu phía repo `InternalManagement` nếu chốt parity đầy đủ (lịch sử phiếu thu/hoàn chi tiết, `ExamYear`/`ExamMonth`, idempotency ghi danh ban đầu) + chạy đủ bộ build/test backend.
5. Tinh chỉnh lại UI/Figma sau khi xong chức năng, đóng gói `Dockerfile`, dựng **Staging Railway** (DB riêng) để test thực tế trên iPhone/Android (cài PWA + Face ID/Vân tay) rồi mới triển khai production.
