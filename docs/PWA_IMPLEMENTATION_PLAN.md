# Kế hoạch PWA quản lý MOLY dùng chung InternalManagement

Ngày lập: 27/11/2026 (Asia/Ho_Chi_Minh)  
Trạng thái: dự án PWA chỉ có tài liệu; chưa viết mã ứng dụng, chưa thay đổi Railway hoặc dữ liệu production.

## 1. Quyết định đã chốt

- PWA là **dự án và repository riêng**. InternalManagement là dự án .NET/WPF/API hiện tại. Hai dự án nằm cạnh nhau trực tiếp trong `C:\Users\ducan\source\repos`.
- PWA bao phủ các nghiệp vụ InternalManagement ngoài Thời trang ở giai đoạn đầu. Thời trang được bổ sung sau mà không phải đổi kiến trúc.
- PWA gọi **InternalManagement API**. Chỉ API .NET truy cập PostgreSQL Railway, chạy migration, kiểm tra quyền và ghi sổ nghiệp vụ. PWA không có connection string, database user hoặc EF migration.
- [Sheet tài chính CSCA](https://docs.google.com/spreadsheets/d/1AWzye37NShkBdI76an31u7OftL1HB2eVDRrLlpyreXc/edit) là nguồn để đối chiếu/nhập dữ liệu cũ. Sau chuyển đổi, InternalManagement là nguồn chính cho học viên, lớp, học phí và tài chính.
- Không triển khai, commit, push hoặc phát hành trong bước lập kế hoạch này.

## 2. Công nghệ

| Phần | Lựa chọn | Lý do và giới hạn |
| --- | --- | --- |
| Giao diện | React + TypeScript + Vite | Build thành tài nguyên tĩnh, chia mã theo màn hình, phù hợp ứng dụng nội bộ nhiều biểu mẫu. |
| Điều hướng và dữ liệu | React Router + TanStack Query | Điều hướng theo module; lấy dữ liệu, làm mới và vô hiệu cache sau khi ghi. Không thêm global state library nếu chưa cần. |
| Giao diện | CSS variables/CSS Modules và bộ component nhỏ tự quản | Ưu tiên tải nhanh, thiết kế cho điện thoại; tránh nhập nguyên một UI framework lớn. |
| PWA | Manifest + `vite-plugin-pwa`/service worker | Cài lên màn hình chính, cache app shell và tài nguyên tĩnh. Không cache response chứa học viên, lương, tài chính hoặc token. Không tự gửi giao dịch tiền khi offline. |
| Server PWA | Fastify + static serving + BFF routes | Một tiến trình Node nhỏ trong cùng repo/service PWA để phục vụ build, giữ phiên và gọi API .NET qua mạng private Railway. Fastify không chứa quy tắc nghiệp vụ hoặc truy cập SQL. |
| Phiên đăng nhập | BFF giữ refresh token trong cookie mã hóa `HttpOnly`, `Secure`, `SameSite`; access token dùng phía server | Trình duyệt chỉ gọi cùng origin PWA. Cần kiểm thử refresh rotation, nhiều tab, hết hạn, logout và CSRF trước production. |
| Kiểm thử PWA | TypeScript check, Vitest cho quy tắc UI, Playwright cho luồng thực tế | Kiểm thử ở ranh giới người dùng/API, đặc biệt ghi danh và thu tiền. |

Chốt phiên bản Node/package tại thời điểm tạo repo, commit lockfile và dùng cùng phiên bản trong CI/Railway. Vite tạo bundle production; Fastify phục vụ static files và route server. Xem [Vite build](https://vite.dev/guide/build), [Fastify static](https://github.com/fastify/fastify-static), [Fastify secure session](https://github.com/fastify/fastify-secure-session), [Vite PWA](https://vite-pwa-org.netlify.app/).

## 3. Cấu trúc hai dự án

Đường dẫn đã chốt:

```text
C:\Users\ducan\source\repos\
├── InternalManagement\       # repo .NET/WPF/API hiện tại
└── InternalManagement-PWA\   # dự án PWA tài liệu trước, mã sau
```

Giữ nguyên repo InternalManagement ở vị trí hiện tại. Thư mục PWA được tạo cạnh nó; chưa có mã ứng dụng hoặc service Railway. Git repository PWA được khởi tạo riêng nhưng chưa có commit; CI và lịch sử phát hành được thiết lập khi bắt đầu code. Không đưa mã PWA vào solution `.slnx` hoặc thư mục `InternalManagement.Desktop`.

## 4. Kiến trúc kết nối và SQL

```text
Điện thoại / trình duyệt
  → HTTPS PWA Railway (React assets + Fastify BFF)
  → HTTP private Railway tới InternalManagement API .NET
  → Npgsql private Railway tới PostgreSQL production
  → outbox/API tích hợp LMS khi nghiệp vụ yêu cầu
```

- BFF chỉ chuyển yêu cầu đã xác thực, giới hạn endpoint và xử lý phiên. Quyền truy cập/tenant/business unit được API .NET xác minh ở mỗi request; việc ẩn nút trên PWA chỉ là hỗ trợ giao diện.
- Service PWA mới nằm trong **cùng Railway project/environment** với API để dùng private networking. Browser không dùng hostname `.railway.internal`; [Railway xác nhận private networking chỉ dành cho server-to-server](https://docs.railway.com/networking/private-networking).
- Không cấp `ConnectionStrings__DefaultConnection`, `DATABASE_URL`, `PGPASSWORD`, JWT signing secret hay LMS service token cho service PWA. PWA chỉ có URL nội bộ của API và khóa mã hóa cookie phiên riêng.
- Tất cả thay đổi schema nằm trong repo InternalManagement, migration EF được API áp dụng theo quy trình deploy. PWA triển khai độc lập sau khi API contract tương ứng đã sẵn sàng.
- Dùng HTTPS public cho PWA; kiểm tra domain, cookie `Secure`, proxy headers, CSP và cache headers. Fastify phải lắng nghe `0.0.0.0:$PORT` trên Railway.
- Với BFF cùng origin, browser không gọi API trực tiếp nên không cần mở CORS. Nếu về sau cho browser gọi API, chỉ thêm đúng origin PWA vào CORS production và kiểm thử preflight.

## 5. Kết quả kiểm tra hiện trạng ngày 27/11/2026

### Railway production và PostgreSQL

- Railway project `moly_managerment`, environment `production` hiện có đúng hai service: `internal-management-api` và `Postgres`; cả hai `SUCCESS`, mỗi service một replica chạy, không có staged change hay cảnh báo đang mở.
- PostgreSQL 18 template có volume `postgres-volume` 5 GB. API build bằng Dockerfile từ `anhcill/Moly-internal@main`; deployment đang chạy là commit `09073bb...`.
- API có `ConnectionStrings__DefaultConnection`, JWT secret, cấu hình yêu cầu DB và tự áp migration khi khởi động. Kiểm tra **chỉ tên biến**, không đọc/lưu bí mật vào tài liệu. Connection string hiện trỏ hostname private Railway và có SSL setting.
- `GET /health/ready` trả `200 Healthy`, kiểm tra PostgreSQL qua `AddNpgSql`. Truy vấn SQL **chỉ đọc** xác nhận 106 bảng public, 39 migration; migration mới nhất `20261122165746_AddEdTechAndFinancePerformanceIndexes` khớp 39 migration trong source. Có các bảng `csca_classes`, `csca_class_students`, `student_receivables`, `student_receipts`, `finance_transactions`, `payroll_periods`.
- Chưa có service PWA, staging environment hoặc biến `Cors__AllowedOrigins*`. Preflight từ origin thử nghiệm trả 204 nhưng không có `Access-Control-Allow-Origin`; kiến trúc BFF tránh phụ thuộc CORS cho browser.
- Kiểm tra trên chỉ chứng minh trạng thái triển khai, kết nối và schema cơ bản; chưa đối soát số liệu nghiệp vụ hoặc thử ghi production.

### API và khoảng trống cần xử lý

| Nghiệp vụ | API đang có | Việc cần hoàn thiện cho PWA |
| --- | --- | --- |
| Đăng nhập | `/api/v1/auth/login`, refresh, logout, me; JWT/RBAC | BFF cookie/session, refresh rotation nhiều request, CSRF, logout mọi tab, kiểm thử quyền. |
| Khóa/lớp | `/api/v1/edtech/courses`, `/api/v1/csca/classes`, lớp LIVE/RECORDING | Tháng/năm thi đang ở `Batch` dạng text; thêm `ExamYear`/`ExamMonth`, backfill và bộ lọc. |
| Học viên | Directory, class detail, ghi danh, sửa/xóa | API ghi danh nhanh cần idempotency và trạng thái tiếp tục sau lỗi mạng; kiểm tra trùng trong nhiều lớp/Party. |
| Học phí | Receivables, receipts/refunds có `ReceivedAt` và `IdempotencyKey` | Ghi danh + phiếu thu phải có luồng API nhất quán/transaction; hiển thị rõ ngày thu, số còn nợ, không tạo giao dịch tài chính hai lần. |
| Giáo viên | Employees CRUD, phân công staff theo lớp | Form tạo giáo viên tối giản nhưng API hiện yêu cầu email và dữ liệu lương; cần quy tắc hồ sơ thiếu email từ Sheet. |
| Lương | Payroll periods, payslips, work entries, approvals, exports; teacher costs riêng | Phân quyền xem lương tổng/cá nhân và tách công giáo viên CSCA khỏi kỳ lương HR. |
| Tài chính | Finance workspace, transactions, cash flow, overview, audit trail | Mặc định lọc đơn vị/nguồn CSCA, Interview, EdTech; quyền admin có báo cáo toàn công ty. Không che các khoản Thời trang trong tổng toàn công ty mà không ghi nhãn. |
| LMS | Course/class mapping, outbox, sync | Tạo khóa/lớp Internal rồi liên kết LMS lần đầu theo quyền; hiển thị trạng thái sync và lỗi. |
| Nội bộ khác | Interview, customers/resources, attendance, questions, subscription/payment reads | Lập ma trận từng màn hình WPF ↔ endpoint/permission ↔ màn hình PWA; bổ sung API khi thật sự thiếu. |
| Quản trị | Permission constants đã có; không thấy controller CRUD users/roles/audit riêng | Xác minh chức năng desktop đang dùng; nếu nằm trong cam kết “đầy đủ ngoài Thời trang”, bổ sung API có phân quyền và audit trước khi coi PWA hoàn tất. |

Nguồn kiểm tra chính: `src/InternalManagement.Api/Controllers/`, `src/InternalManagement.Api/Program.cs`, `src/InternalManagement.Application/Common/Security/Permissions.cs`, `src/InternalManagement.Infrastructure/Services/FinanceWorkspaceService.cs`, `docs/LMS_CALENDAR_PROJECTION_CONTRACT.md`.

## 6. Phạm vi chức năng PWA giai đoạn đầu

1. **Trang chủ:** công việc gần đây, học viên mới, lớp sắp học/thi, nợ học phí, cảnh báo sync theo quyền; mỗi thẻ dẫn vào chi tiết.
2. **Khóa & lớp:** khóa học, môn/chương trình, lớp theo tháng/năm thi, LIVE/RECORDING, học phí, giảm giá, lịch, buổi học, điểm danh, lớp học, giáo viên, trạng thái LMS.
3. **Học viên:** danh bạ, tìm theo mã/email/điện thoại, hồ sơ, nhiều lớp đăng ký, ghi danh/sửa, học phí, công nợ, lịch sử thu/hoàn.
4. **Giáo viên/nhân sự:** hồ sơ, tìm/tạo, gán lớp, lịch dạy, công giáo viên, nhân viên và chấm công theo quyền.
5. **Tài chính:** phiếu thu, hoàn, ứng/chi giáo viên, giao dịch, tài khoản tiền, báo cáo dòng tiền, doanh thu/công nợ theo lớp và kỳ thi, audit.
6. **Lương:** kỳ lương, công, điều chỉnh, phiếu lương, quy trình duyệt/trả/công bố và phiếu lương cá nhân theo đúng permission.
7. **EdTech/Interview/nội bộ:** khóa học, nội dung/ngân hàng câu hỏi khi được phép, dữ liệu đọc từ LMS, khách hàng Interview, tài liệu và khách hàng nội bộ.
8. **Hệ thống:** trạng thái đồng bộ, liên kết LMS, hàng đợi lỗi/retry và quản trị người dùng/quyền nếu ma trận parity xác nhận cần có.

**Ngoài phạm vi giai đoạn đầu:** sản phẩm, kho, sản xuất, đơn hàng, hoàn hàng, định giá và màn hình Thời trang. Các API/tables Thời trang hiện có tiếp tục hoạt động cho Desktop và các báo cáo cấp công ty. PWA không xóa hoặc di chuyển chúng.

## 7. Luồng quan trọng nhất: tạo lớp và ghi danh trên điện thoại

Đặc tả đối chiếu chi tiết với màn hình, API và nghiệp vụ Internal: [STUDENT_ENROLLMENT_PAYMENT_PARITY.md](STUDENT_ENROLLMENT_PAYMENT_PARITY.md). Đây là danh sách bắt buộc để kiểm chứng giảm giá, sáu trạng thái học phí, thu thêm, hoàn tiền và hủy; các bước tóm tắt bên dưới không thay thế đặc tả này.

1. Người dùng bấm **Thêm học viên**, tìm hồ sơ bằng email/số điện thoại/mã. Nếu có nhiều kết quả, chọn thủ công; không gộp chỉ theo tên.
2. Chọn **khóa học** (chương trình/môn lâu dài), **kỳ thi tháng/năm**, **lớp**. Nếu tháng thi mới nhưng cùng môn, tạo lớp mới dưới khóa cũ. Nếu chương trình/môn chưa có, người có quyền `CoursesManage` tạo khóa rồi trở lại bước đang làm.
3. Tạo lớp trong biểu mẫu ngắn: loại LIVE/RECORDING, mã lớp duy nhất, học phí, lịch/ngày, kỳ thi và giáo viên (có thể gán sau). Kiểm tra lớp tương tự trước khi lưu. Người có quyền `CscaClassesManage` mới thấy nút tạo.
4. Ghi danh có giảm giá riêng theo học viên, trạng thái thanh toán, ngày đến hạn. Xác nhận học phí phải thu trước khi gửi.
5. Nếu đã nhận tiền, ghi nhận số tiền, thời điểm thu theo `Asia/Ho_Chi_Minh`, mô tả và idempotency key ổn định theo contract mới. Hiện API ghi tiền ban đầu thành bút toán gắn `CscaClassStudent`, chưa tạo `StudentReceipt`; cần chuẩn hóa luồng này, trả kết quả xác nhận và cho tra cứu sau timeout trước khi PWA gửi lại.
6. Màn hình kết quả hiển thị học viên, lớp, tiền đã thu, còn nợ và trạng thái LMS. Nút thêm học viên tiếp theo giữ lớp đang chọn.

**Thay đổi API ưu tiên:** một command ghi danh/thu tiền hoặc orchestration transaction phía .NET để không có trạng thái “đã tạo học viên nhưng phiếu thu chưa rõ kết quả”. Nếu tách thành nhiều request, bắt buộc có idempotency cho ghi danh, khả năng resume và màn hình đối soát. Không dùng `PUT .../payment` để tự ý tăng tổng tiền khi học viên đã có sổ công nợ; dùng receipt/refund API. Cùng một học viên có thể có nhiều ghi danh, nhưng từng ghi danh gắn lớp/khóa rõ ràng.

## 8. Dữ liệu, migration và Sheet cũ

- Thêm `ExamYear` và `ExamMonth` cho lớp qua migration EF; kiểm tra `1..12`, index lọc `(company_id, course_id, exam_year, exam_month, class_type, status)`. Không đặt unique trên tháng thi vì một tháng có thể có nhiều lớp. `Batch` vẫn phục vụ hiển thị/compatibility, đồng bộ với trường mới trong giai đoạn chuyển tiếp.
- Lập bảng mapping từng dòng Sheet → khóa, lớp, học viên, giáo viên, phiếu thu. Dòng tiếp theo chỉ ghi môn không tự động tạo học viên mới; cần xác nhận thuộc học viên nào. Số tiền `VND/VNĐ` chuyển thành decimal; ngày dạng địa phương được chuẩn hóa.
- Chạy import thử trên staging, xuất danh sách trùng/mơ hồ và tổng tiền theo ngày/lớp. Chỉ import production sau khi đối soát count, tổng thu, các khoản thiếu và lỗi từng dòng. Import dùng API hoặc job backend có idempotency, không cho PWA ghi thẳng SQL/Google Sheet.
- Phiếu thu cũ phải giữ ngày thu từ Sheet. Học viên có email/điện thoại thiếu hoặc bất thường vào hàng cần xác minh; không sinh email giả để vượt validation.
- Migration production: backup, kiểm tra diff và migration SQL, kiểm tra dữ liệu `Batch` cũ, chạy trên staging, xác nhận thời gian lock/rollback, sau đó mới áp production. API hiện có `DatabaseStartup__ApplyMigrationsOnStartup=true`; cần quyết định rõ migration chạy ở bước release nào để tránh hai deployment đồng thời tự migrate.

## 9. Bảo mật, hiệu năng và hành vi PWA

- BFF nhận cookie mã hóa, `HttpOnly/Secure/SameSite`, kiểm tra `Origin` và CSRF cho thao tác ghi; đặt `Cache-Control: no-store` cho auth, học viên, tài chính, lương. Access/refresh token không vào localStorage, service worker cache hoặc log.
- API kiểm tra permission trên từng endpoint. PWA ẩn menu theo `/auth/me` nhưng luôn xử lý 401/403/429 rõ ràng; không lưu dữ liệu người khác sau logout hoặc đổi tài khoản.
- Service worker chỉ cache app shell, font/icon tĩnh có phiên bản. Khi offline, hiển thị trạng thái mất kết nối và giữ biểu mẫu nháp trong bộ nhớ phiên; không tự hàng đợi thu tiền, hoàn tiền, lương hoặc thao tác xóa.
- Dùng phân trang, tìm kiếm có debounce, lazy-load module lương/báo cáo/biểu đồ, tránh tải toàn bộ danh bạ khi mở app. Đặt ngân sách bundle, kiểm thử mạng di động và thiết bị Android/iPhone thực tế.
- Các nút ghi tiền hiển thị số tiền, ngày, đối tượng và yêu cầu xác nhận; khóa nút khi đang gửi, hiển thị mã giao dịch/idempotency để hỗ trợ đối soát.
- Audit request có correlation ID qua PWA → API; log che email/điện thoại, token và số tài khoản. Theo dõi 401/403/5xx, thời gian API, sync outbox, lỗi đăng nhập/refresh.

## 10. Railway và môi trường

1. Bắt đầu code trong repository PWA riêng, thêm CI chạy typecheck/lint/build/test. Tạo Railway service `internal-management-pwa` từ repo này trong project hiện tại; service API và Postgres giữ nguyên nguồn.
2. Tạo staging environment với **database staging riêng**, API staging và PWA staging. Kiểm tra mọi biến connection string sau khi tạo environment để không trỏ production. Không copy dữ liệu cá nhân production sang staging nếu chưa ẩn danh.
3. Service PWA chỉ có `API_INTERNAL_URL`, session encryption key, cấu hình origin/domain và biến Node cần thiết. API/DB secrets chỉ ở service hiện tại. Kiểm tra private DNS và `GET /health/ready` từ BFF.
4. Cấu hình PWA health endpoint, HTTPS domain, deployment restart policy và cache headers. API/PWA độc lập deploy; thay API contract tương thích ngược trước, rồi mới bật màn hình PWA mới.
5. Release production theo thứ tự: backup + schema/API → smoke API và migration → PWA → smoke điện thoại và đối soát số liệu → mở quyền người dùng. Không tự ghi vào production trong quá trình lập kế hoạch.
6. Rollback PWA bằng deployment cũ hoặc tắt route. Rollback API phải kiểm tra tương thích schema; không tự downgrade migration production. Giữ log và backup để phục hồi có kiểm chứng.

## 11. Thứ tự thực hiện và tiêu chí nghiệm thu

| Pha | Kết quả | Gate hoàn thành |
| --- | --- | --- |
| 0. Audit parity | Ma trận WPF → API → permission → PWA, chốt các màn hình ngoài Thời trang | Không còn nghiệp vụ ngoài Thời trang bị bỏ quên hoặc ghi rõ API gap. |
| 1. Nền tảng | Repo song song, React/Vite, Fastify BFF, session, PWA shell, CI, staging | Login/refresh/logout, 401/403, cookie/CSRF, install trên Android/iOS được kiểm thử. |
| 2. Dữ liệu học | Migration kỳ thi; khóa/lớp/giáo viên/học viên; ghi danh + receipt | Không trùng lớp/ghi danh/phiếu thu khi double tap, retry hoặc mất mạng; đối soát tài chính đúng. |
| 3. Vận hành giáo dục | Lịch/buổi/điểm danh, RECORD, LMS mapping/sync, Interview/EdTech | Thay đổi trên PWA hiện ở Desktop và ngược lại; quyền LMS đúng theo thanh toán. |
| 4. Tài chính và lương | Công nợ, thu chi, báo cáo, teacher costs, HR/payroll, export | Tổng tiền khớp Desktop/API cùng bộ lọc; quyền xem lương được kiểm thử cả positive và negative. |
| 5. Parity và phát hành | Nội bộ, quản trị/sync, accessibility, performance, UAT | Toàn bộ ma trận ngoài Thời trang đạt; backup/rollback drill, Railway health và giám sát đạt. |

Trước mỗi phát hành backend, chạy build solution, `InternalManagement.UnitTests`, `InternalManagement.DesktopTests`, integration tests và PostgreSQL/Testcontainers job theo `docs/ARCHITECTURE.md`; kiểm tra `tools/VerifySourceSize.ps1` cho C# viết tay. PWA chạy typecheck, unit tests có ý nghĩa, Playwright các luồng ghi danh/thu tiền/quyền, kiểm tra PWA install/offline/cập nhật phiên bản. Không commit/push/tag trước khi người dùng xác nhận theo AGENTS.md.

## 12. Các quyết định cần khóa trước khi viết mã

1. Đường dẫn local đã chốt ở mục 3; còn cần chốt tên Git repository và domain PWA trước khi triển khai.
2. Vai trò nào được tạo khóa, lớp, giáo viên; ai được nhập phiếu thu; ai xem bảng lương tổng và ai chỉ xem cá nhân.
3. Quy tắc một khóa học dùng nhiều kỳ thi, cách đặt mã lớp và quy tắc RECORD độc lập/mirror.
4. Mức parity quản trị người dùng/roles, ngân hàng câu hỏi và các chức năng internal hiện chưa có API riêng.
5. Cách xử lý giáo viên từ Sheet thiếu email; không tạo hồ sơ giả khi import.
6. Nguồn duy nhất cho dữ liệu mới sau import và cách xuất/đối soát Sheet về sau.

Những quyết định trên không chặn việc dựng nền tảng/staging và ma trận API, nhưng phải được xác nhận trước khi cho luồng ghi production hoạt động.
