# Hướng dẫn làm việc — InternalManagement PWA

## Ranh giới dự án

- Đây là dự án PWA độc lập tại `C:\Users\ducan\source\repos\InternalManagement-PWA`, nằm cạnh `C:\Users\ducan\source\repos\InternalManagement`.
- InternalManagement API .NET là nơi duy nhất thực thi nghiệp vụ và truy cập PostgreSQL Railway. Không đưa SQL connection string, database driver, migration hoặc LMS secret vào PWA.
- PWA dùng API hiện có; nếu thiếu API, thay đổi thuộc repo InternalManagement và phải có kiểm thử ở đó.
- Giai đoạn đầu bao phủ nghiệp vụ ngoài Thời trang; giữ khả năng thêm Thời trang sau.

## Trạng thái hiện tại

Chỉ có tài liệu chuẩn bị. Không tạo mã ứng dụng, cài package, đổi Railway hoặc ghi production cho đến khi người dùng yêu cầu triển khai.

## Khi bắt đầu triển khai

- Đọc `README.md`, `docs/PWA_IMPLEMENTATION_PLAN.md`, `docs/TECH_STACK.md`, `docs/PATHS_AND_REPOS.md`, `docs/RAILWAY_CLI.md` và `docs/API_FEATURE_MAP.md`.
- Kiểm tra API contract và quyền trên backend trước mỗi màn hình. BFF không có quy tắc học phí/lương.
- Mọi thao tác thu/hoàn tiền phải có idempotency, xác nhận và đối soát. Không cache dữ liệu nhạy cảm hoặc token trong service worker/localStorage.
- Dùng staging với database riêng trước production. Không commit, push, deploy hoặc tạo release tag khi chưa có xác nhận của người dùng.
- Khi sửa repo InternalManagement, tuân theo `AGENTS.md` của repo đó, giới hạn C# 1.000 dòng và chạy build cùng hai bộ test bắt buộc.
