# Data — Task Management

Thư mục này chứa dữ liệu đầu vào/output được phép lưu trong repo (seed/sample cho task manager).

## Phân loại dữ liệu

- `public`: có thể chia sẻ công khai.
- `internal`: dùng nội bộ, không chứa PII/credential.
- `confidential`: nhạy cảm, cần owner approve trước khi commit.
- `restricted`: không commit; chỉ lưu ngoài repo hoặc local ignored path.

## Quy tắc

- Không commit credential, token, service account, file lương, PII.
- Danh sách Người (person) chỉ lưu tên + vai trò nội bộ; KHÔNG lưu thông tin liên hệ cá nhân nhạy cảm.
- Ghi nguồn dữ liệu trong `docs/` trước khi xử lý.
- File seed lớn nên để dạng SQL/CSV gọn; file lớn/raw cân nhắc gitignore sau khi owner đồng ý.

## Index

| File/Folder | Nguồn | Classification | Có commit? | Ghi chú |
|-------------|-------|----------------|------------|---------|
| `TASKS.md` (ngoài repo) | `/Users/nta7/Meeting note/Meeting note - markdown (1)/TASKS.md` | internal | Không | Hệ task hiện hữu ~1006 task / 190 meeting; nguồn import mốc M1.5; chứa tên người nội bộ → giữ ngoài repo, không commit raw |
| seed sạch (sau) | sinh từ import + cleanup | internal | Cân nhắc | D1 seed sau khi normalize alias/deadline/project |
