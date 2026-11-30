# Bản đồ chức năng PWA ↔ InternalManagement API

Đây là danh sách khởi đầu để lập ma trận parity chi tiết. Mọi route được gọi qua Fastify BFF cùng origin; quyền vẫn do .NET API kiểm tra. Trước khi code mỗi màn hình, đối chiếu controller, request/response DTO và permission hiện hành.

| Module PWA | API .NET hiện có | Việc cần chốt/bổ sung |
| --- | --- | --- |
| Đăng nhập/tài khoản | `/api/v1/auth/login`, `refresh-token`, `logout`, `me`, `change-password` | BFF cookie/CSRF/refresh rotation; thiết kế cho nhiều tab và logout. |
| Khóa học | `/api/v1/edtech/courses` | Tạo khóa chỉ cho môn/chương trình mới; quyền `CoursesManage`. |
| Lớp/kỳ thi | `/api/v1/csca/classes` | `ExamYear`, `ExamMonth`, chuẩn mã lớp; LIVE/RECORDING; quyền `CscaClassesManage`. |
| Học viên | `/api/v1/csca/students`, `/api/v1/csca/classes/{id}` và `.../students` | Tra cứu trùng, ghi danh nhanh idempotent, nhiều lớp của một Party; quyền `CscaStudentsManage`. |
| Thu/hoàn học phí | `/api/v1/finance/workspace/receivables`, `.../receipts`, `.../refunds` | Transaction/resume cho ghi danh + receipt, thời điểm thu, idempotency; quyền `FinanceTransactionsManage`. |
| Giáo viên và lớp | `/api/v1/employees`, `/api/v1/csca/classes/{id}/staff` | Hồ sơ giáo viên thiếu email từ Sheet, gán vai trò và đơn giá; quyền `EmployeesManage`, `CscaClassesManage`. |
| Lịch/điểm danh | `/api/v1/csca/classes/{id}/schedules`, `sessions`, `attendance` | Kiểm tra loại lịch nguồn LMS trước khi cho sửa; quyền theo CSCA. |
| Tài chính/báo cáo | `/api/v1/finance/*`, `/api/v1/finance/workspace`, `/api/v1/finance/profit/*` | Bộ lọc đơn vị/nguồn, không giấu Fashion trong tổng toàn công ty, audit; quyền Finance. |
| Lương HR | `/api/v1/payroll/*`, `/api/v1/payroll-exports/*` | ViewAll/Personal, duyệt/trả/công bố; kiểm thử quyền và chống thao tác lặp. |
| Công giáo viên CSCA | `/api/v1/payroll/csca-teacher-costs`, `/api/v1/finance/workspace/teachers` | Tách khỏi kỳ lương HR, tránh trả hai lần. |
| EdTech/Interview/nội bộ | `/api/v1/edtech/*`, `/api/v1/interview/*`, `/api/v1/noi-bo/{segment}/*` | Từng màn hình cần kiểm tra endpoint và role; phần chỉ đọc LMS giữ read-only. |
| Đồng bộ/hệ thống | `/api/v1/lms-integration/*`, `/api/v1/application-orchestration/*`, `/api/v1/system/sync/*` | Mapping lần đầu, outbox, retry; chỉ người có quyền SystemSync/DeadLetters. |
| Quản trị người dùng/role/audit | Permission constants có trong source; chưa thấy CRUD controller chuyên dụng | Audit WPF để chốt parity; nếu PWA phải có, bổ sung API .NET trước. |

Thời trang, Kho, Sản xuất, Đơn hàng và các màn hình định giá liên quan nằm ngoài giai đoạn đầu. Không xóa API hoặc bảng đang phục vụ Desktop.

## Kiểm thử bắt buộc cho mỗi module

1. So cùng dữ liệu với Desktop/API theo một tài khoản, company và business unit.
2. Người có quyền thao tác được; người không có quyền nhận 403 từ API dù gọi BFF trực tiếp.
3. Retry, double tap và mất kết nối không tạo trùng giao dịch.
4. Danh sách lớn dùng phân trang và không rò dữ liệu sau logout/đổi tài khoản.
5. Các màn hình tiền/lương kiểm tra tổng và trạng thái theo đúng nguồn dữ liệu.
