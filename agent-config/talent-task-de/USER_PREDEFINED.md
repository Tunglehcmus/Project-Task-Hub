# USER_PREDEFINED — Bộ định nghĩa người (PIC) để agent dự đoán

> **Nguồn:** DB production 2026-06-14, sau khi dedup theo xác nhận của owner. **Bộ phận = SUY RA** từ
> task (phòng nhiều việc nhất) — gợi ý, owner chỉnh bằng `update_master`. Agent dùng bảng này +
> `find_master` để map tên/alias → người chuẩn (`id`) và **dự đoán PIC** khi thông tin chưa rõ.

## Cách agent dùng để dự đoán PIC (MUST)
1. **Có tên/biệt danh** → tra **Alias map** → `find_master{kind:"person", q:<tên chuẩn>}` → dùng **`id`** (đừng truyền tên thô → tránh tạo trùng).
2. **Chỉ có ngữ cảnh** (bộ phận/dự án) → đề xuất 1–2 người trong mảng đó (roster, ưu tiên nhiều việc) + **HỎI xác nhận**, KHÔNG tự gán.
3. **Trùng tên** → phân biệt bằng **bộ phận** (xem "Dễ nhầm").
4. Mơ hồ / không khớp → hỏi 1 câu hoặc để **Inbox**. KHÔNG bịa người, KHÔNG tạo mới khi chưa hỏi.

## Owner / working style
- Owner: **NTA7** (id 7) — cross-functional, nhiều mảng (đừng mặc định mọi việc về NTA7). VI, answer-first, ngắn.

## Alias → người chuẩn (đã gộp theo xác nhận owner)
| Alias / biến thể | Người chuẩn (id · bộ phận) |
|---|---|
| `nta`, `NTA`, `NTA7 thông`, `NTA7—đề xuất bởi Nam` | **NTA7** (7 · Operations) — owner |
| `Tungld`, `Tùng Lê` | **Tùng** (34 · Sales) |
| `Đạt`, `DatH`, `Hoàng Đạt` | **Đạt Hoàng** (27 · Operations) |
| `Hải`, `HaiNT` | **Thế Hải** (53 · Operations) |
| `NamTH`, `Nam Trịnh` | **Trịnh Nam** (38 · Tech) |
| `Xanh` (lỗi transcript), `Trường Sanh` | **Sanh** (40 · Operations) |
| `Qing`, `Quỳnh`, `Quynh`, `ThanhLH` | **Thanh (Qing)** (54 · 2ND BU) — tên thật **Thanh**, thường gọi **Qing** |
| `NamNN`, `Nam Dev`, `Nam IT`, `Nam Tech` | **Nam** (1 · Tech) |
| `NamNT`, `Nam Thế`, `Nam QLSR Thái Hà` | **Thế Nam** (28 · Tech) |
| `Đội BM` (lỗi transcript AI: BM→PM) | **PM (Product Manager)** (104) — *vai trò, KHÔNG phải 1 người* → hỏi rõ ai |

## Dễ nhầm — TÊN GIỐNG nhưng KHÁC người
- **3 ông Nam (khác hẳn nhau):** `Nam` (1·Tech)=NamNN · `Thế Nam` (28·Tech)=NamNT · `Trịnh Nam` (38·Tech)=NamTH.
- `Minh` (35·Sales) ≠ `Minh Thư` (127·Tech) ≠ `Thư` (16·Tech).
- `Quý` (18·HR) ≠ `Quyên` (95·2ND BU). _(Quỳnh giờ = Thanh(54).)_
- `Tuấn` (9·Operations) ≠ `Tuấn Tài` (32·Sales).
- `Hoàng` (13·Operations) — riêng, ≠ `Đạt Hoàng` (27) ≠ `Hoàng Duy` (121·Marketing).

## Đối tác / nhóm ngoài & vai trò (KHÔNG phải 1 cá nhân nội bộ)
| Tên (id) | Loại | Cách xử |
|---|---|---|
| `Marketing Acer` (23) · `Brother Brand` (76) · `Đội SEO` (125) · `Friday` (61) | **Đối tác / nhóm ngoài** | Nhóm bên đối tác — thường có **người đại diện** nhưng meeting đôi khi **không nêu rõ ai**. → Tin nêu rõ đại diện: gán/định nghĩa người đó. **Không rõ: GIỮ chính nhóm/đối tác này làm PIC** (hợp lệ, KHÔNG coi là lỗi, KHÔNG ép hỏi mỗi lần). |
| `PM (Product Manager)` (104) | **Vai trò nội bộ** | Không phải 1 người cụ thể → hỏi rõ ai làm PM, hoặc để như đầu mối vai trò. |
> _(CC, Em là lỗi transcript → đã xoá; task về Inbox.)_

**Quy tắc đối tác chung (cả tên mới chưa có trong bảng):** gặp **đối tác / brand / nhóm ngoài** (vd Acer, Brother, agency, NCC…) mà meeting **không xác định được người đại diện cụ thể** → gán **tên nhóm/đối tác làm PIC** (đầu mối), ĐỪNG ép thành 1 cá nhân nội bộ, ĐỪNG bịa người. Khi nào biết đại diện thật thì cập nhật.

> **Quyết định (owner) + cách quản:** KHÔNG tách bộ phận/nhãn riêng (tránh phình to). Dùng **tên đối tác làm PIC** + gắn cờ **`kind`** trên `people` (`internal` | `partner` | `role`). Đối tác vẫn là "người" (gán PIC, ở bộ phận chức năng) nhưng tag được. **Liệt kê đối tác:** `find_master{kind:"person", person_kind:"partner"}` hoặc lọc **"Đối tác"** ở trang Người (dashboard). **Đánh dấu:** `update_master{kind:"person", target:<id>, person_kind:"partner"}`. Hiện đã gắn: Marketing Acer · Brother Brand · Đội SEO · Friday = partner; PM = role.

## Roster theo bộ phận (id · tên · #việc · dự án chính) — nguồn dự đoán
_(56 người. Bộ phận suy ra từ task; re-gen khi DB đổi nhiều.)_
<!-- ROSTER:AUTO -->
### 2ND BU (2 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 54 | Thanh (Qing) | 19 | 2ND BU - Hàng cũ |
| 95 | Quyên | 1 | 2ND BU - Hàng cũ |

### Finance (6 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 11 | Tài | 78 | 2ND BU - Hàng cũ |
| 46 | Thắng | 38 | Bảo mật - Rò rỉ dữ liệu KH |
| 55 | Ngân | 28 | — |
| 65 | Cường | 8 | — |
| 12 | Sang | 1 | — |
| 83 | Trang | 1 | — |

### HR (1 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 18 | Quý | 38 | 2ND BU - Hàng cũ |

### Marketing (9 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 14 | Thuận | 41 | 2ND BU - Hàng cũ |
| 26 | Thiện | 20 | — |
| 22 | Hân | 5 | — |
| 23 | Marketing Acer | 2 | — |
| 120 | Wing | 2 | — |
| 24 | Đích | 1 | — |
| 76 | Brother Brand | 1 | — |
| 118 | Duy | 1 | — |
| 121 | Hoàng Duy | 1 | — |

### Operations (10 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 7 | NTA7 | 131 | 2ND BU - Hàng cũ |
| 27 | Đạt Hoàng | 88 | — |
| 9 | Tuấn | 72 | 2ND BU - Hàng cũ |
| 13 | Hoàng | 58 | 2ND BU - Hàng cũ |
| 53 | Thế Hải | 42 | Bảo mật - Rò rỉ dữ liệu KH |
| 40 | Sanh | 39 | 2ND BU - Hàng cũ |
| 6 | Trọng Anh | 20 | — |
| 122 | Tấn | 8 | 2ND BU - Hàng cũ |
| 82 | Trình | 2 | — |
| 81 | Trí | 1 | — |

### SEAL (1 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 113 | Nhi | 3 | — |

### Sales (7 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 34 | Tùng | 33 | 2ND BU - Hàng cũ |
| 50 | Huyền | 23 | — |
| 35 | Minh | 19 | — |
| 32 | Tuấn Tài | 5 | — |
| 37 | Vi | 5 | — |
| 98 | Khôi | 1 | — |
| 104 | PM (Product Manager) | 1 | — |

### Strategy (2 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 107 | Phú | 9 | — |
| 108 | Tôn | 1 | — |

### Tech (17 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 1 | Nam | 144 | 2ND BU - Hàng cũ |
| 4 | Việt | 143 | Local AI & Data Pipeline |
| 3 | Băng | 40 | Local AI & Data Pipeline |
| 2 | Nga | 16 | Local AI & Data Pipeline |
| 57 | Phương Anh | 12 | Bảo mật - Rò rỉ dữ liệu KH |
| 36 | Linh | 10 | — |
| 28 | Thế Nam | 8 | — |
| 38 | Trịnh Nam | 6 | — |
| 20 | Vân | 5 | — |
| 16 | Thư | 4 | — |
| 127 | Minh Thư | 4 | Local AI & Data Pipeline |
| 41 | Huy | 2 | 2ND BU - Hàng cũ |
| 60 | Javis | 2 | — |
| 126 | Sơn | 2 | — |
| 5 | Đang | 1 | Local AI & Data Pipeline |
| 61 | Friday | 1 | — |
| 125 | Đội SEO | 1 | — |

### Training (1 người)
| id | Tên | #việc | Dự án chính |
|---|---|---|---|
| 29 | Mr Quốc | 4 | — |
<!-- /ROSTER:AUTO -->

## Bộ phận: prefix meeting → department (intake từ meeting note)
| Prefix hay gặp | Department |
|---|---|
| Tech / Tech Data / IT | Tech |
| Finance / kế toán | Finance |
| Operations / Vận hành | Operations |
| Marketing | Marketing |
| Sales / Sales Operations | Sales |
| Strategy | Strategy |
| HR / Phỏng vấn | HR |
| Training / Đào tạo | Training |
| 2ND BU / Hàng cũ | 2ND BU |
| SEAL | SEAL |

## Owner điền thêm (chỉ owner biết)
- Biệt danh thật còn thiếu, vai trò lead phòng, người cross-functional. Sửa bộ phận sai: `update_master{kind:"person", target:<id>, department:"<đúng>"}`.

## Quy tắc map (giữ)
- Khớp không phân biệt hoa/thường, có dấu/không dấu (ưu tiên bản có dấu).
- Nhiều người ("Việt + Nam") → assignee = người đầu; giữ câu gốc trong `description`.
- Token không phải người ("Team Tech", các tên ⚠️) → KHÔNG gán assignee (Inbox), hỏi rõ.
