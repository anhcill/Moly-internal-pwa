# Đối chiếu luồng học viên, học phí và công nợ với InternalManagement

Ngày đối chiếu: 27/11/2026. Phạm vi: CSCA, từ chọn lớp đến ghi danh, sửa hồ sơ, giảm giá, thu tiền, hoàn tiền, hẹn nợ, hủy và xem lịch sử. Đây là đặc tả cho PWA; chưa có mã PWA hoặc thao tác ghi dữ liệu Railway.

## Nguyên tắc đối chiếu

- PWA phải thể hiện **mọi dữ liệu và thao tác của luồng Internal**, kể cả các nhánh ít gặp. Giao diện điện thoại có thể chia thành nhiều bước thay vì sao chép một hộp thoại dài.
- `CscaStudentDialog` là giao diện nhập/sửa học viên. Khi đã có `StudentReceivable`, API không cho sửa trực tiếp `PaidAmount` hoặc `PaymentStatus`; phải dùng phiếu thu/hoàn của Finance Workspace. PWA cần thể hiện ranh giới này rõ ràng.
- Các con số trên Figma chỉ là dữ liệu minh họa. Không chép tên, email, số điện thoại thật từ ảnh người dùng vào thiết kế.
- API .NET giữ quyền quyết định về số tiền, trạng thái, phân quyền, công nợ, bút toán và LMS. PWA không tự sửa SQL Railway.

## 1. Danh mục trường và cách hiển thị

| Nhóm | Trường Internal | Yêu cầu trong PWA |
| --- | --- | --- |
| Lớp | Khóa học, lớp, mã lớp, học phí niêm yết | Chọn khóa/lớp, thấy học phí trước khi nhập; có nhánh tạo khóa rồi tạo lớp và trở về bản nháp ghi danh. Khi đổi lớp phải tính lại tiền. |
| Hồ sơ | `StudentCode` | Hiển thị mã học viên tự sinh, chỉ đọc khi thêm mới; khi chọn hồ sơ cũ thì giữ mã đã có. |
| Hồ sơ | `StudentName` | Bắt buộc, loại khoảng trắng thừa. |
| Hồ sơ | `Age`, `Hometown`, `PhoneNumber`, `Email` | Tuổi tùy chọn nhưng nếu nhập phải từ 1–120; quê quán, điện thoại và email tùy chọn. Tìm hồ sơ cũ theo mã/tên/email/điện thoại; không tự gộp chỉ dựa vào tên. |
| Học phí | `PaymentStatus` | Thể hiện cả sáu trạng thái ở mục 2; trạng thái giao dịch đã ghi sổ là kết quả từ API, không cho sửa tổng tiền bằng thao tác thay trạng thái. |
| Học phí | `PaidAmount` | Khi thêm mới: số tiền đã đóng, định dạng VND. Sau khi có sổ công nợ: hiển thị thu ròng và dùng phiếu thu/hoàn để thay đổi. |
| Ưu đãi | `DiscountAmount`, `DiscountNote` | Giảm giá học nhiều khóa và lý do; số giảm từ 0 đến học phí gốc; cho sửa theo quyền, tính lại phải thu/còn nợ trước khi lưu. |
| Nợ | `DebtDueDate` | Ngày hẹn trả nợ; hỗ trợ chọn ngày rõ ràng trên điện thoại và hiển thị khi còn nợ. |
| Khác | `Notes` | Ghi chú thêm; giữ trong chi tiết và khi sửa. |
| Lịch sử tiền | Phiếu thu, phiếu hoàn, ngày giao dịch, diễn giải, mã giao dịch | Danh sách riêng dưới hồ sơ/công nợ; có bước xác nhận và trạng thái gửi để tránh gửi trùng. |

Nguồn: `InternalManagement.Desktop/Services/CscaStudentDialog.cs`, `CscaStudentDialog.Helpers.cs`, `src/InternalManagement.Application/Features/CscaInterview/DTOs/CscaDtos.cs`.

### Tạo khóa và lớp ngay trong luồng

- Tạo **khóa học** theo Desktop: tên khóa, học phí/giá khóa (không âm), mô tả. API còn hỗ trợ slug, ảnh, trạng thái và tên module; nếu PWA cho nhập nâng cao phải khớp DTO và quyền `CoursesManage`. Giá khóa EdTech và học phí **lớp CSCA** là hai trường riêng, không tự đồng nhất.
- Tạo **lớp**: khóa học, hình thức học phí (chính thức/có phí hoặc học thử/0 đ), hình thức học (`LIVE`, Record kế thừa, video độc lập), lớp Live nguồn khi Record kế thừa, mã lớp tự sinh hoặc nhập, tên lớp, đợt/khóa tuyển sinh (`Batch`), học phí lớp, ngày bắt đầu/kết thúc. Ngày kết thúc không trước ngày bắt đầu.
- Record không phải lớp học thử và phải có học phí > 0. Record kế thừa bắt buộc chọn lớp LIVE nguồn hợp lệ; video độc lập không dùng lớp nguồn. Sau tạo LIVE cần dẫn tới lập lịch; Record kế thừa hiển thị nguồn học liệu; video độc lập dẫn tới quản lý nội dung.
- Tháng/năm thi có cấu trúc vẫn là **thay đổi API cần làm**: Internal hiện lưu `Batch` dạng text. Không giả định API đã có `ExamMonth`/`ExamYear` hoặc dùng hai trường thiết kế này để ghi trực tiếp production.

Nguồn: `InternalManagement.Desktop/MainWindow.Csca.cs` (`CreateCscaClassDialog_Click`), `MainWindow.EdTech.cs` (`CreateCourseDialog_Click`), `CscaDtos.cs` và `EdTechDtos.cs`.

## 2. Trạng thái và phép tính

| Giá trị API | Nhãn Internal | PWA cần thể hiện |
| --- | --- | --- |
| `Pending` | Chưa đóng | Đã đóng 0; hiện số còn nợ và hẹn ngày thu. |
| `Partial` | Đóng một phần | Đã đóng > 0 nhưng chưa đủ; cho ghi phiếu thu bổ sung. |
| `Paid` | Đã đóng đủ | Số phải thu đã được thanh toán; hiện số còn nợ 0. |
| `Failed` | Thất bại | Giữ nhãn trạng thái và nguyên nhân nếu có; không đồng nhất với chưa đóng. |
| `Refunded` | Hoàn tiền | Thể hiện phiếu hoàn và số đã hoàn; trạng thái có thể do nghiệp vụ Finance tính lại. |
| `Cancelled` | Đã hủy | Hiển thị lịch sử, khóa các thao tác thu/sửa công nợ không hợp lệ và phản ánh thu hồi quyền LMS. |

- **Học phí phải thu** = `max(0, học phí niêm yết − giảm giá)`; lớp học thử có thể có học phí phải thu bằng 0.
- **Còn nợ** = `max(0, phải thu − thu ròng)`; thu ròng = tổng đã thu − tổng hoàn.
- Biểu mẫu Internal có nút nhanh **Đóng đủ 100%**, **Đóng 50%** (làm tròn theo logic hiện tại), **Chưa đóng (0 đ)**. Mỗi lần sửa giảm giá hoặc số đã đóng phải cập nhật công thức và trạng thái ngay trên màn hình.
- Tự động chọn `Pending`/`Partial`/`Paid` theo số tiền cho học phí dương; Internal giữ lựa chọn `Failed`/`Refunded`/`Cancelled` khi tính lại. Với lớp miễn phí, Internal có thể giữ lựa chọn `Paid` dù số đã đóng là 0. PWA cần kiểm thử các ngoại lệ này trước khi chốt hành vi.
- Không cho giảm giá âm hoặc lớn hơn học phí; không cho số đã đóng âm hoặc lớn hơn phải thu. API cũng kiểm tra các giới hạn này.

Nguồn: `CscaStudentDialog.cs` (ô tài chính, nút nhanh, tính công nợ, kiểm tra trước lưu), `CscaStudentDialog.Helpers.cs` (`ResolveAutomaticPaymentStatus`), `CscaService.Students.cs`, `FinanceWorkspaceService.cs`, `DomainEnums.cs`.

## 3. Luồng thao tác bắt buộc

### A. Ghi danh mới

1. Chọn lớp hoặc tạo khóa/lớp mới rồi quay lại; hiển thị học phí lớp đã chọn.
2. Tìm học viên hiện có. Nếu có hồ sơ phù hợp, cho chọn và điền sẵn tên, tuổi, quê quán, điện thoại, email; kiểm tra trùng trong lớp. Mã học viên được API tự sinh hoặc dùng lại theo quy tắc hiện có.
3. Nhập đủ trường ở mục 1. Chọn một trong sáu trạng thái có hỗ trợ từ Internal; giao diện hướng dẫn các lựa chọn tiền hợp lệ, đặc biệt `Refunded` và `Cancelled`.
4. Nhập giảm giá, lý do, số đã đóng; có ba nút nhanh; xem công thức và còn nợ tức thời. Nếu còn nợ, có ngày hẹn trả. Nhập ghi chú.
5. Xem lại hồ sơ, khóa/lớp, học phí gốc, giảm giá, phải thu, đã đóng, còn nợ, trạng thái, hạn nợ; xác nhận đúng một lần. Nếu lỗi mạng phải tra cứu kết quả trước khi gửi lại.

### B. Sửa học viên và giảm giá

- Cho sửa hồ sơ, ghi chú, giảm giá/lý do và ngày hẹn nợ theo quyền. Thay đổi giảm giá phải hiện tác động lên phải thu/còn nợ trước khi lưu.
- Khi API đã có `StudentReceivable`, **không dùng** `PUT .../students/{id}/payment` để tự đổi `PaidAmount` hoặc `PaymentStatus`; API hiện từ chối. Dùng phiếu thu, phiếu hoàn và thao tác hủy công nợ ở Finance Workspace.
- Nếu giảm giá mới làm phải thu thấp hơn thu ròng, yêu cầu giải quyết phần chênh lệch theo nghiệp vụ hoàn/điều chỉnh trước; không tự tạo số âm hoặc sửa lịch sử tiền.

### C. Ghi phiếu thu bổ sung

- Chỉ khi còn nợ > 0. Số tiền > 0 và không vượt số còn nợ. Nhập ngày thực thu, diễn giải; ngày thực tế không ở tương lai theo Desktop.
- Mỗi giao dịch có `IdempotencyKey` ổn định. Hiển thị trạng thái đang gửi, mã kết quả và lịch sử phiếu; sau timeout tra cứu trước khi thử lại.
- API tạo `StudentReceipt` và bút toán thu, cập nhật thu ròng/trạng thái và đối chiếu quyền LMS.
- Tiền đóng ngay lúc ghi danh hiện được CSCA ghi thành bút toán tổng hợp từ học viên, **không tạo `StudentReceipt`**. Vì vậy lịch sử PWA phải phân biệt "thu ban đầu khi ghi danh" với phiếu thu bổ sung; không được bịa mã phiếu cho khoản ban đầu. Cần chuẩn hóa contract trước khi triển khai chức năng tra cứu đầy đủ.

### D. Hoàn tiền

- Chỉ khi thu ròng > 0. Số hoàn > 0 và không vượt thu ròng. Nhập ngày hoàn thực tế, diễn giải/lý do, xem lại người nhận, lớp và số tiền trước khi xác nhận.
- API tạo `StudentRefund` và bút toán chi, cập nhật số đã hoàn, thu ròng, còn nợ/trạng thái và quyền LMS; không đổi nhãn sang `Refunded` bằng một thao tác giao diện không có phiếu hoàn.
- Hoàn một phần và hoàn toàn bộ là hai tình huống riêng; trạng thái cuối do API trả về, không suy đoán từ số tiền trên máy khách.

### E. Hủy công nợ / hủy ghi danh / xóa khỏi lớp

- Chỉ hủy công nợ khi **thu ròng bằng 0**. Nếu đã nhận tiền, hoàn hết trước rồi mới hủy. Cần màn hình xác nhận tác động lên học viên, lớp và LMS.
- Hủy giữ lịch sử công nợ/giao dịch để tra cứu. Xóa học viên khỏi lớp là thao tác khác; API từ chối xóa nếu đã có lịch sử công nợ. PWA phải phân biệt rõ **Hủy** với **Xóa khỏi lớp**.
- Không đưa nút hủy vào trạng thái đã hủy. Sau thao tác, tải lại dữ liệu từ API và hiện kết quả thật.

### F. Danh sách, chi tiết và báo cáo

- Tìm học viên theo tên, mã, điện thoại, email; lọc đã đóng đủ, đóng một phần, còn nợ, chưa đóng và các trạng thái vòng đời còn lại.
- Chi tiết lớp/học viên phải hiển thị học phí gốc, giảm giá, lý do, phải thu, đã đóng ròng, đã hoàn, còn nợ, hạn nợ, ghi chú và lịch sử thu/hoàn. Tổng theo lớp và xuất Excel/CSV phải giữ các cột tương ứng với Internal.
- Số tiền và trạng thái trong danh sách lấy từ API sau mỗi giao dịch, không dựa trên bản nháp hay cache cũ.

## 4. API, quyền và khoảng trống phải giải quyết trước khi coi là ngang tính năng

| Thao tác | API hiện có | Quyền | Lưu ý |
| --- | --- | --- | --- |
| Tìm học viên / xem lớp | `GET /api/v1/csca/students`, chi tiết lớp | Quyền đọc CSCA tương ứng | Cần kiểm tra lọc/phân trang cho điện thoại. |
| Ghi danh | `POST /api/v1/csca/classes/{id}/students` | `CscaStudentsManage` | Request có tên, liên hệ, tuổi, quê, giảm giá, số đã đóng, trạng thái, hạn nợ, ghi chú. Chưa có idempotency cho toàn bộ ghi danh. |
| Sửa học viên | `PUT /api/v1/csca/classes/{id}/students/{studentId}/payment` | `CscaStudentsManage` | Tên endpoint là `payment` nhưng cũng sửa hồ sơ/giảm giá; không đổi số tiền/trạng thái khi đã có sổ công nợ. |
| Xóa khỏi lớp | `DELETE /api/v1/csca/classes/{id}/students/{studentId}` | `CscaStudentsManage` | Có điều kiện từ chối khi đã có sổ công nợ. |
| Xem công nợ | `GET /api/v1/finance/workspace/receivables` | `FinanceReportsView` | Cần nối đúng student/class và trạng thái đã hủy để xem lịch sử. |
| Thu, hoàn | `POST .../receivables/{id}/receipts`, `POST .../receivables/{id}/refunds` | `FinanceTransactionsManage` | Có idempotency, ngày giao dịch, diễn giải, giới hạn số tiền. |
| Hẹn thu / hủy công nợ | `PUT .../receivables/{id}` | `FinanceTransactionsManage` | Hủy chỉ khi thu ròng bằng 0. |

**Các việc API cần chốt trước khi nối PWA production:** ghi danh kèm thu tiền ban đầu theo transaction/idempotency; cách hiển thị lịch sử công nợ đã hủy (list hiện loại học viên `Cancelled`); quy tắc chuyển trạng thái `Failed`/`Refunded`/`Cancelled` khi đã có sổ công nợ; validation email/điện thoại và trùng hồ sơ; quyền phối hợp giữa CSCA và Finance cho người nhập trên điện thoại. Chưa tuyên bố luồng đạt parity cho đến khi có kiểm thử tích hợp cho các nhánh này.

**Sai khác cần xử lý trước khi dùng số liệu ở giao diện:** `FinanceWorkspaceService.ReceivableDto` trả `PaidAmount = PaidAmount lưu sổ − RefundedAmount` (đã là **thu ròng**) và trả riêng `RefundedAmount`. Desktop `FinanceWorkspaceView.xaml.cs` lại tính số có thể hoàn bằng `row.PaidAmount - row.RefundedAmount`, và `FinanceReceivableItem.OverpaidAmount` cũng trừ thêm lần nữa. Sau một phiếu hoàn, cách tính ở Desktop có thể thấp hơn số thu ròng thật; điều kiện hủy trên server vẫn kiểm tra thu ròng đúng. PWA phải dùng số thu ròng do API trả về, đối chiếu test server và không sao chép phép trừ hai lần. Cần thống nhất lại tên/ý nghĩa DTO và sửa Desktop/API cùng test trước khi công bố ngang tính năng.

**Khoảng trống lịch sử:** API hiện có lệnh tạo `StudentReceipt`/`StudentRefund` nhưng chưa thấy endpoint đọc riêng danh sách phiếu thu/hoàn theo học viên; response lệnh chỉ là `StudentReceivableDto`, không có mã phiếu. Tiền đóng ban đầu khi ghi danh được ghi qua `FinancePostingService` theo `CscaClassStudent`, không có `StudentReceipt`; với hồ sơ cũ Finance Workspace còn dựng `OpeningReceivable` chỉ đọc cho đến lần thu/hoàn đầu tiên. Màn hình lịch sử, mã phiếu và kiểm tra kết quả sau timeout trong Figma là yêu cầu API phải bổ sung/xác nhận, chưa phải khả năng đã sẵn có. API cần trả nguồn gốc từng khoản để không hiển thị khoản thu ban đầu thành phiếu thu giả hoặc tính hai lần.

## 5. Danh sách màn hình Figma phải có

- Danh sách học viên: tìm kiếm, lọc sáu trạng thái, thẻ nợ/hạn nợ, mở chi tiết.
- Thêm học viên: mã tự sinh, họ tên, tuổi, quê quán, điện thoại, email, gợi ý hồ sơ cũ.
- Chọn khóa, kỳ thi và lớp; tạo khóa/lớp còn thiếu rồi quay lại.
- Học phí: sáu trạng thái, giảm giá, lý do, số đã đóng, ba nút nhanh, công thức và số còn nợ tức thời, hạn nợ, ghi chú.
- Xem lại và kết quả ghi danh: đầy đủ các giá trị tài chính và trạng thái LMS.
- Chi tiết/sửa học viên: hồ sơ, giảm giá, công nợ, lịch sử phiếu; nút theo quyền.
- Thu thêm, hoàn một phần/toàn bộ, hẹn nợ, hủy công nợ: mỗi thao tác có biểu mẫu, xác nhận, kết quả/lỗi và trạng thái khi mất mạng.
- Chi tiết tài chính lớp và báo cáo/xuất file: các cột Internal đang xuất và tổng theo bộ lọc.

### Vị trí bản thiết kế hiện tại

Tệp [InternalManagement-PWA trên Figma](https://www.figma.com/design/GHasqLyFk1w4C3dgcorCak) hiện có các màn hình tĩnh sau. Mỗi dòng là điểm kiểm tra thiết kế, **chưa phải tính năng PWA đã code**.

| Trang Figma | Màn hình | Kiểm tra nghiệp vụ |
| --- | --- | --- |
| 02 · Học viên & ghi danh | 02-A danh sách; 02-B hồ sơ; 02-L chọn hồ sơ trùng | Tìm, lọc, mã tự sinh, tên, tuổi, quê quán, điện thoại, email, không gộp nhầm người. |
| 02 · Học viên & ghi danh | 02-C chọn khóa/lớp; 02-D học phí; 02-E sáu trạng thái | Tạo khóa/lớp nếu thiếu; giảm giá, lý do, đã đóng, ba nút nhanh, phải thu/còn nợ, hạn nợ, ghi chú. |
| 02 · Học viên & ghi danh | 02-F xem lại; 02-G kết quả; 02-H chi tiết; 02-I sửa; 02-J lọc; 02-K xóa/hủy | Xác nhận một lần, tải lại trạng thái API, sửa giảm giá, phân biệt xóa khỏi lớp và hủy công nợ. |
| 03 · Khóa học & lớp | 03-B tạo lớp; 03-C quy tắc Record; 03-D tạo khóa | Học phí lớp tách giá khóa; LIVE/Record, nguồn học liệu, Batch, ngày, lớp học thử. |
| 05 · Học phí & phiếu thu | 05-A công nợ; 05-B thu thêm; 05-C hoàn; 05-D chặn hủy; 05-E xác nhận hủy; 05-F lịch sử; 05-G hẹn nợ; 05-H tài chính lớp; 05-I mất mạng | Đúng thu ròng, giới hạn thu/hoàn, lịch sử khoản thu ban đầu và phiếu, điều kiện hủy, báo cáo/xuất file, không gửi trùng sau timeout. |

Trước khi code, chốt trạng thái tương tác và lỗi của từng màn hình với các endpoint thực tế. Các khoảng trống API tại mục 4 là điều kiện mở khóa tương ứng, đặc biệt lịch sử phiếu và xác minh giao dịch sau timeout.

## 6. Tiêu chí kiểm chứng parity

Đối chiếu từng màn hình với Desktop, DTO, API và test. Chạy các kịch bản: không giảm/giảm hết; 0%/50%/100%; sửa giảm giá sau khi đã thu; lớp miễn phí; hoàn một phần/toàn bộ; thu lại sau hoàn; hủy khi chưa thu, hủy sau hoàn hết, từ chối hủy khi còn thu ròng; bấm gửi lại sau mất mạng; hồ sơ trùng; lớp đổi giữa bản nháp; quyền chỉ xem/ghi danh/quản lý tài chính; LMS cấp và thu hồi quyền. Mỗi kịch bản phải xác nhận số liệu ở học viên, lớp, công nợ, phiếu, báo cáo và LMS, không chỉ nhìn giao diện.
