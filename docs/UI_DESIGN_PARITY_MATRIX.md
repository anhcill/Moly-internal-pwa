# Ma trận thiết kế PWA đối chiếu InternalManagement

Ngày rà soát: 27/11/2026. Tệp thiết kế: [InternalManagement-PWA trên Figma](https://www.figma.com/design/GHasqLyFk1w4C3dgcorCak). Phạm vi giai đoạn này là các chức năng ngoài Thời trang. Các artboard là **thiết kế tĩnh có lớp chỉnh sửa được**, chưa phải PWA chạy thật hoặc prototype đã nối nút.

## Quy ước thiết kế

- Khung điện thoại rộng 390 px; nền xanh rất nhạt, bề mặt trắng/xanh nhạt, chữ xanh đậm và nút chính xanh biển. Trường nhập, nút, dòng dữ liệu và thẻ lọc dùng thành phần Figma tái sử dụng.
- Điều hướng chính: Trang chủ, Học viên, Khóa/lớp, Tài chính, Tất cả chức năng. Mục sâu và nút ghi dữ liệu hiển thị theo quyền từ `/auth/me`; API vẫn quyết định 403.
- Mỗi thao tác ghi tiền, hủy, xóa, trả/công bố lương có bước xem lại hoặc xác nhận; khi kết quả mạng không rõ phải tra cứu trước khi gửi lại. Dữ liệu mẫu trong Figma là giả lập.
- Giá khóa EdTech, học phí lớp CSCA, số phải thu, đã thu ròng, đã hoàn và còn nợ là các số khác nhau. Không dùng công thức ở Desktop đang trừ tiền hoàn hai lần.
- Tình trạng trong bảng dưới là **đã có màn hình mô tả nghiệp vụ**, không đồng nghĩa API đã đủ hoặc parity đã được kiểm thử.

## 1. Chỉ mục màn hình và nguồn đối chiếu

| Phân hệ | Màn hình Figma | Nguồn Internal chính | Nhánh đã thể hiện |
| --- | --- | --- | --- |
| Đăng nhập, điều hướng | 01-A đến 01-D | `LoginView`, `DashboardView`, `AuthController`, `MainWindow.Navigation*` | Đăng nhập, trang chủ, menu mọi phân hệ theo quyền, tìm nhanh có phân loại kết quả. |
| Học viên | 02-A đến 02-P | `CustomersView`, `CscaStudentDialog`, `CscaController`, `CscaService.Students` | Danh sách, trùng hồ sơ, nhập/sửa, chọn/tạo lớp, giảm giá, sáu trạng thái, học thử, chuyển chính thức, khách website, nhiều ghi danh. |
| Khóa và lớp | 03-A đến 03-O | `CourseManagementView`, `MainWindow.Csca`, `EdTechController`, `CscaController` | Tạo/sửa khóa và lớp, LIVE/Record, học liệu nguồn, lịch, buổi, điểm danh, phòng, nhân sự lớp, tài chính/hòa vốn, xóa có điều kiện. |
| Giáo viên, nhân sự | 04-A đến 04-J | `EmployeesView`, `EmployeeDialog`, `EmployeesController`, API staff CSCA | Mã và hồ sơ, email, đơn vị/phòng ban, trả công toàn thời gian/bán thời gian, ngân hàng, CV, trạng thái, gán/sửa/gỡ lớp. |
| Học phí, công nợ | 05-A đến 05-L | `FinanceWorkspaceView`, `FinanceWorkspaceService`, `CscaStudentDialog` | Thu, hoàn, hạn nợ, hủy, lịch sử, in/sao kê, nhắc Zalo dạng sao chép, báo cáo lớp, kết quả chưa rõ khi mất mạng. |
| Tài chính | 06-A đến 06-M | `FinanceWorkspaceView`, `CompanyFinanceView`, `CashAccountsAndAuditView`, finance API | Sổ thu/chi, phiếu thực tế, dòng tiền tháng, công/ứng/hoàn ứng/chuyển giáo viên, kế hoạch, quỹ/tài khoản, audit, báo cáo toàn công ty và xuất. |
| Lương và chấm công HR | 07-A đến 07-M | `PayrollView`, `AttendanceView`, `PayrollGuideView`, payroll/attendance API | Tạo kỳ, đồng bộ/tính/kiểm tra, đầu việc, thưởng phạt, sửa nguồn, duyệt/trả/công bố, phiếu cá nhân, chấm công và xem trước import. |
| EdTech, Interview, nội bộ | 08-A đến 08-K | `QuestionBankView`, `InterviewCustomersView`, `InternalDataView`, EdTech/Interview/InternalData API | Khách/gói Interview, tổng hợp tiền, câu hỏi/phiên bản/publish, khách và subscription EdTech đọc, khách/tài liệu nội bộ CRUD. |
| LMS, đồng bộ, tài khoản | 09-A đến 09-I | `LmsOperationsView`, `SyncRunsView`, `AuthController`, LMS/SystemSync API | Mapping khóa, outbox/retry, lịch sử chạy, dead letter, đổi mật khẩu, offline/kết quả chưa rõ, 403 và thiếu API. |

Các trang `00` và `10` lần lượt chứa trang tổng quan thiết kế và thành phần tái sử dụng. Mã màn hình được đặt trên từng artboard để tìm ngay trong Figma.

## 2. Luồng học viên và tiền bắt buộc kiểm chứng

1. Tìm học viên cũ theo mã/tên/điện thoại/email, chọn đúng người; nếu thiếu khóa hoặc lớp thì tạo rồi trở lại bản nháp.
2. Nhập mã tự sinh, họ tên, tuổi, quê, liên hệ; chọn lớp chính thức hoặc học thử. Học phí gốc của lớp và giảm giá từng ghi danh được tách rõ.
3. Sáu trạng thái `Pending`, `Partial`, `Paid`, `Failed`, `Refunded`, `Cancelled`; ba nút nhanh 0%, 50%, 100%; số phải thu và còn nợ tính tức thời; hạn nợ, lý do giảm, ghi chú.
4. Xem lại và gửi một lần. Thu tiền sau khi có `StudentReceivable` phải qua receipt; hoàn tiền qua refund; hủy chỉ khi thu ròng bằng 0. Xóa khỏi lớp là thao tác khác hủy công nợ.
5. Tiền đóng lúc ghi danh hiện là bút toán từ `CscaClassStudent`, chưa có `StudentReceipt` riêng. Màn hình lịch sử ghi rõ nguồn khoản này, không tạo mã phiếu giả.
6. Khi mạng mất sau lệnh ghi, khóa nút và tra cứu kết quả. Danh sách, báo cáo lớp, LMS và sổ tiền phải cùng một trạng thái sau khi API xác nhận.

Xem [đặc tả chi tiết luồng học viên và học phí](STUDENT_ENROLLMENT_PAYMENT_PARITY.md) để đối chiếu trường, quyền, công thức, điều kiện API và kịch bản test.

## 3. Điều kiện trước khi nói PWA ngang tính năng Internal

| Mục | Trạng thái kiểm tra | Việc cần làm trước khi code/kết nối |
| --- | --- | --- |
| Tương tác Figma | Artboard tĩnh, chưa nối prototype | Nối điều hướng, trạng thái loading/empty/error, back/cancel, xác nhận và ngắt mạng; thử trên màn hình nhỏ, chữ lớn và bàn phím điện thoại. |
| API ghi danh ban đầu | Chưa idempotent toàn luồng | Bổ sung command hoặc khả năng resume, truy vấn kết quả theo khóa yêu cầu; không sinh hai học viên/bút toán sau timeout. |
| Lịch sử thu/hoàn | Chưa thấy endpoint đọc phiếu theo học viên; khoản đầu không có phiếu | Bổ sung contract lịch sử có nguồn, mã chứng từ thật, ngày và người ghi. Cho xem cả công nợ đã hủy. |
| Số thu ròng | DTO Finance trả `PaidAmount` đã trừ hoàn; Desktop có phép trừ thêm | Thống nhất DTO/tên trường, sửa Desktop/report exporter và test đối soát trước khi dùng số đó trên PWA. |
| Kỳ thi | `Batch` vẫn là text | Thêm `ExamMonth`/`ExamYear` ở API/DB, backfill và bộ lọc; thiết kế tháng thi chưa được ghi production. |
| Quyền | Nhiều quyền CSCA, Finance, Payroll, LMS tách riêng | Kiểm thử từng role, company và business unit; quyền ẩn nút không thay kiểm tra server. |
| EdTech customers/subscriptions/payments | API hiện chỉ GET | UI chỉ xem; muốn sửa phải bổ sung endpoint và kiểm thử. |
| Interview lịch hẹn theo ngày giờ | API hiện lưu khách/gói/số buổi, chưa có lịch buổi | Không gọi UI là lịch đặt buổi thật cho đến khi có API lịch. |
| Quản trị user/role | Chưa xác nhận CRUD controller | Bổ sung API/audit nếu yêu cầu parity cho thao tác Desktop tương ứng; chưa có nút lưu giả. |
| Tệp CV và import chấm công | Desktop dùng chọn tệp cục bộ | Chốt API upload/storage, preview lỗi và giới hạn tệp cho điện thoại trước khi triển khai. |
| Đối soát Railway | Chưa ghi production từ PWA | Chạy staging cùng schema/API, kiểm tổng học viên, phiếu, tiền, lương, LMS; production chỉ sau kiểm chứng. |

## 4. Kiểm tra thiết kế còn phải chạy

- Đối chiếu mỗi nút trên artboard với endpoint/request/permission hiện hành; ghi rõ nút nào chỉ là yêu cầu API tương lai.
- Kiểm các nhánh ít gặp: miễn phí, giảm hết học phí, hoàn một phần/toàn bộ, hủy sau hoàn hết, một học viên nhiều lớp, Record kế thừa/độc lập, công giáo viên từ LMS, kỳ lương ở từng trạng thái.
- Kiểm nội dung và kích thước trên Android/iPhone, bàn phím che trường, vùng chạm tối thiểu, tương phản, chữ lớn, chỉ báo bắt buộc/lỗi và trạng thái không có dữ liệu.
- Sau khi nối prototype, cho người dùng thực hiện từ đầu đến cuối: tạo lớp mới → ghi danh → thu/hoàn/hủy; tạo giáo viên → gán lớp → công dạy; tạo kỳ lương → kiểm → duyệt → trả → xem phiếu.
