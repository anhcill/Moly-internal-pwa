# Đường dẫn và quyền sở hữu

## Hai dự án song song

```text
C:\Users\ducan\source\repos\
├── InternalManagement\       API .NET, WPF, EF migrations, tests
└── InternalManagement-PWA\   tài liệu hiện tại; UI/BFF ở giai đoạn code
```

Không chuyển repo InternalManagement. PWA có Git history và CI riêng khi phát triển. Chỉ backend repo có schema PostgreSQL và migration. Không thêm PWA vào `.slnx` của InternalManagement.

## Nơi tra cứu trong backend

| Việc | Đường dẫn |
| --- | --- |
| API controllers | `C:\Users\ducan\source\repos\InternalManagement\src\InternalManagement.Api\Controllers` |
| Startup, CORS, health, migration | `C:\Users\ducan\source\repos\InternalManagement\src\InternalManagement.Api\Program.cs` |
| Quyền | `C:\Users\ducan\source\repos\InternalManagement\src\InternalManagement.Application\Common\Security\Permissions.cs` |
| EF migrations | `C:\Users\ducan\source\repos\InternalManagement\src\InternalManagement.Infrastructure\Persistence\Migrations` |
| Quy tắc thu học phí | `C:\Users\ducan\source\repos\InternalManagement\src\InternalManagement.Infrastructure\Services\FinanceWorkspaceService.cs` |
| Hợp đồng LMS | `C:\Users\ducan\source\repos\InternalManagement\docs\LMS_CALENDAR_PROJECTION_CONTRACT.md` |

## Companion LMS

Repo LMS liên quan nằm ở `C:\Users\ducan\Documents\Codex\2026-07-24\anhcill-csca-interview-git-https-github\CSCA-Course\WebsiteReactVCK-master`. Management sở hữu học viên, lớp, học phí và quyền học; LMS sở hữu nội dung, tài khoản LMS, tiến độ. Việc tạo/liên kết khóa/lớp LMS lần đầu theo hợp đồng sync, không coi thao tác tạo lớp trên PWA là đã tạo xong LMS.

## Dữ liệu

- **PostgreSQL Railway production:** một nguồn dữ liệu hiện tại, chỉ InternalManagement API dùng connection string.
- **Google Sheet:** [Bảng tài chính Moly CSCA](https://docs.google.com/spreadsheets/d/1AWzye37NShkBdI76an31u7OftL1HB2eVDRrLlpyreXc/edit) dùng để đối soát/nhập lịch sử, không là database của PWA.
- **PWA:** chỉ giữ app shell tĩnh và phiên đăng nhập; không sao chép bảng học viên/lương/tài chính vào cache offline.
