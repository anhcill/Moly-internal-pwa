# Công nghệ và thư viện dự kiến

Trạng thái: đã chốt hướng công nghệ; **chưa cài package hoặc tạo mã**. Phiên bản cụ thể được khóa bằng lockfile khi bắt đầu implementation và kiểm tra tương thích Node/CI/Railway khi đó.

## Nền tảng

| Vai trò | Lựa chọn | Ghi chú |
| --- | --- | --- |
| Giao diện | React + TypeScript | Mỗi module tách route và tải khi cần. |
| Build/dev | Vite | Xuất bundle tĩnh, typecheck chạy riêng trong CI. |
| Điều hướng | React Router | Route bảo vệ theo quyền; API vẫn là nơi kiểm tra quyền thật. |
| Server state | TanStack Query | Phân trang, cache ngắn, làm mới sau thao tác ghi; không persist dữ liệu nhạy cảm. |
| UI | CSS variables + CSS Modules + component nhỏ | Thiết kế mobile-first, không lấy nguyên thư viện UI lớn. |
| PWA | Manifest + `vite-plugin-pwa` | Cache app shell/assets phiên bản; loại trừ auth, API, học viên, lương, tài chính. |
| Server PWA | Fastify + `@fastify/static` | Một service Node phục vụ bundle và BFF routes. Không kết nối PostgreSQL. |
| Cookie/session | `@fastify/secure-session` hoặc cơ chế tương đương đã kiểm thử | Cookie mã hóa `HttpOnly`, `Secure`, `SameSite`; khóa chỉ ở service PWA. Kiểm thử refresh token rotation và nhiều tab. |
| Kiểm thử | Vitest + Testing Library + Playwright | Unit test hành vi có giá trị và E2E nghiệp vụ/permission. |

## Ranh giới Fastify

Fastify là **lớp web/BFF mỏng**. Nó nhận request cùng origin từ trình duyệt, quản lý cookie phiên, gọi InternalManagement API qua Railway private network, chuyển response về UI và cung cấp health endpoint. Mọi kiểm tra học phí, lương, tenant, permission, audit, LMS sync và transaction thuộc API .NET.

```text
React trong điện thoại → Fastify cùng origin → API .NET → PostgreSQL
```

Lợi ích của BFF là browser không giữ refresh token trong localStorage và không cần CORS sang API. Cần bảo vệ CSRF/Origin cho request ghi, giới hạn đường dẫn proxy, che token trong log và không cache response nhạy cảm. Nếu phiên cookie mã hóa chứa refresh token, kiểm thử tình huống nhiều request cùng refresh; mở rộng nhiều replica chỉ sau khi xác minh cách xử lý race.

## Quy tắc giữ ứng dụng nhẹ

- Bundle theo module; lazy-load báo cáo, biểu đồ, bảng lương và trang quản trị.
- Dùng icon SVG nhỏ, ảnh tối ưu, font hệ thống trước khi thêm font ngoài.
- Không thêm Redux, thư viện biểu đồ lớn hoặc component framework toàn cục nếu chưa có nhu cầu đo được.
- Danh sách học viên/lớp dùng phân trang và tìm kiếm server-side; không tải toàn bộ dữ liệu vào điện thoại.
- Đo tải đầu, kích thước bundle và tương tác trên Android/iPhone mạng di động trước mỗi phát hành.
- Offline chỉ mở được app shell/trang thông báo; không queue thao tác thu tiền, hoàn tiền hoặc duyệt lương.

## Nguồn tài liệu chính

- [Vite production build](https://vite.dev/guide/build)
- [Fastify static serving](https://github.com/fastify/fastify-static)
- [Fastify secure session](https://github.com/fastify/fastify-secure-session)
- [TanStack Query React](https://tanstack.com/query/latest/docs/framework/react/overview)
- [Vite PWA](https://vite-pwa-org.netlify.app/)
- [Railway private networking](https://docs.railway.com/networking/private-networking)
