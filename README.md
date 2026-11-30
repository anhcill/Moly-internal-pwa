# InternalManagement PWA

Dự án PWA quản lý MOLY trên điện thoại. Thư mục này nằm cạnh dự án `InternalManagement`. Xem trạng thái và các phân hệ đã code tại [Tiến độ triển khai](docs/PROGRESS.md).

## Bắt đầu đọc

0. [Tiến độ triển khai hiện tại](docs/PROGRESS.md) — các phân hệ đã code, kết quả kiểm thử, cách chạy local và thứ tự làm tiếp.
1. [Kế hoạch triển khai](docs/PWA_IMPLEMENTATION_PLAN.md) — phạm vi, kiến trúc, luồng nghiệp vụ, kiểm thử và thứ tự thực hiện.
2. [Công nghệ và thư viện dự kiến](docs/TECH_STACK.md) — React/Vite, Fastify BFF, PWA và thư viện tối thiểu.
3. [Đường dẫn và ranh giới dự án](docs/PATHS_AND_REPOS.md) — vị trí hai dự án, quyền sở hữu dữ liệu và companion LMS.
4. [Railway CLI](docs/RAILWAY_CLI.md) — trạng thái đã xác minh, lệnh đọc an toàn và quy trình triển khai sau này.
5. [Bản đồ API](docs/API_FEATURE_MAP.md) — các module ngoài Thời trang và phần còn thiếu trước khi làm PWA đầy đủ.
6. [Đối chiếu học viên và học phí](docs/STUDENT_ENROLLMENT_PAYMENT_PARITY.md) — từng trường, sáu trạng thái, giảm giá, thu, hoàn, hủy, quyền và các kịch bản kiểm chứng với Internal.
7. [Ma trận thiết kế UI](docs/UI_DESIGN_PARITY_MATRIX.md) — chỉ mục các artboard Figma, đối chiếu chức năng Desktop/API và điều kiện trước khi gọi PWA ngang tính năng.

[Bản thiết kế Figma Design](https://www.figma.com/design/GHasqLyFk1w4C3dgcorCak) gồm các trang di động cho từng phân hệ; số liệu trong bản thiết kế chỉ mang tính minh họa.

## Nguyên tắc chính

Điện thoại → PWA → InternalManagement API .NET → PostgreSQL Railway. PWA không kết nối SQL và không tự triển khai nghiệp vụ học phí, lương hay phân quyền. Chỉ API .NET sở hữu schema và migration.

Tài liệu này là điểm khởi đầu cho giai đoạn code sau. Không có thay đổi production trong bước chuẩn bị hiện tại.
