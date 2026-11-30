# Railway CLI — hướng dẫn cho dự án PWA

Trạng thái kiểm tra ngày 27/11/2026: Railway CLI `5.58.0` đã đăng nhập. Chỉ thực hiện lệnh đọc trong bước chuẩn bị. **Chưa tạo PWA service, chưa đổi biến, chưa deploy.**

## Định danh production đã xác minh

| Tài nguyên | Tên | ID |
| --- | --- | --- |
| Project | `moly_managerment` | `ac75b4cd-3092-4f04-8924-89f931d40482` |
| Environment | `production` | `04d02371-23f1-47c5-8a38-83538df3e3db` |
| API | `internal-management-api` | `08ebbf58-7c31-46b1-8471-4e3ab59feb05` |
| Database | `Postgres` | `1e10e154-6955-4257-80a1-c81765ab0342` |

API và Postgres đang `SUCCESS`, mỗi service một replica chạy. API public domain hiện là `https://internal-management-api-production-6f08.up.railway.app`; `/health/ready` trả `200 Healthy`. PostgreSQL có volume `postgres-volume`. Database có 39 migration; migration mới nhất khớp source là `20261122165746_AddEdTechAndFinancePerformanceIndexes`.

## Lệnh đọc an toàn từ PowerShell

Chạy trong repo InternalManagement đã liên kết Railway, hoặc thêm `--project` và `--environment` theo ID ở trên:

```powershell
railway --version
railway whoami
railway status --json
railway service list --json
railway deployment list --project ac75b4cd-3092-4f04-8924-89f931d40482 --environment 04d02371-23f1-47c5-8a38-83538df3e3db --service 08ebbf58-7c31-46b1-8471-4e3ab59feb05 --limit 5 --json
Invoke-WebRequest 'https://internal-management-api-production-6f08.up.railway.app/health/ready'
```

`railway variable list --json` có thể trả **giá trị secret**. Khi chỉ cần kiểm tra cấu hình, chỉ in tên biến:

```powershell
$pwaRailwayVars = railway variable list --service internal-management-api --environment production --json | ConvertFrom-Json -AsHashtable
$pwaRailwayVars.Keys | Sort-Object
Remove-Variable pwaRailwayVars
```

Không dán output đầy đủ của biến môi trường, connection string, password, JWT key hoặc token vào chat, tài liệu, Git hay log.

## Kết nối dự kiến khi triển khai

1. Tạo staging environment và database staging độc lập; xác minh connection string của API staging trước khi mở PWA staging. Không để staging trỏ Postgres production.
2. Tạo `internal-management-pwa` là **service thứ ba trong cùng Railway project** từ repo PWA riêng. Service PWA có public HTTPS domain và một biến server-side `API_INTERNAL_URL` trỏ private domain/port của API cùng environment.
3. PWA service **không nhận** `DATABASE_URL`, `ConnectionStrings__DefaultConnection`, `PGPASSWORD`, JWT signing secret hoặc LMS secret. Browser gọi PWA origin; Fastify gọi API bằng private DNS Railway.
4. Sau này deploy API trước khi PWA cần contract mới. Với migration: backup, xem SQL/diff, thử staging, xác nhận version, rồi mới production. Ghi lại deployment ID và kiểm tra trạng thái `SUCCESS`; lệnh upload `railway up --detach` chưa chứng minh deploy thành công.
5. Sau deploy: kiểm tra PWA health, API `/health/ready`, login/refresh/logout, quyền, ghi danh và phiếu thu trên staging; đối soát rồi mới mở production. Rollback frontend bằng deployment cũ; API rollback phải kiểm tra tương thích schema.

Không chạy lệnh ghi Railway hoặc SQL cho đến giai đoạn triển khai được yêu cầu. Tham khảo [Railway private networking](https://docs.railway.com/networking/private-networking) và [Railway deploy guide](https://docs.railway.com/guides/deployments).
