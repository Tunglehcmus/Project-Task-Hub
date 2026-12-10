# TAGS — Impact + work labels

> Agent phải luôn gắn **1 impact tag**: `Revenue`, `Profit`, hoặc `Operations`.
> Server khóa agent path theo master label hiện có: trước khi dùng label mới, đối chiếu `find_master{kind:"label"}`. Nếu thiếu `Revenue`/`Profit`/`Operations`, báo owner seed label; không bịa label khác.

## Nguyên tắc MUST

1. **Mỗi task có đúng 1 impact tag** trong `labels[]`: `Revenue` / `Profit` / `Operations`.
2. **Priority suy ra từ impact** theo bảng bên dưới; không tạo nhãn "gấp".
3. **Tối đa 2 nhãn/task**: impact tag + tối đa 1 work label optional.
4. Work label cũ chỉ để lọc loại việc; impact tag mới là trục bắt buộc.

## Impact tag

| Tag | Màu gợi ý | Khi nào dùng | Priority mặc định |
|-----|-----------|--------------|-------------------|
| `Revenue` | green | Tăng/giữ doanh thu, chạy/mở bán, giữ kênh bán hoạt động, chống thất thoát tiền/đơn, hoặc đang chặn việc Revenue | `high` |
| `Profit` | blue | Cắt chi phí, giảm hao hụt, tối ưu margin/giá vốn/rebate/P&L, tăng lợi nhuận | `medium` |
| `Operations` | gray | Giữ hệ thống chạy, nền tảng, quy trình nội bộ, vận hành thường ngày, docs, meeting, cleanup | `low` hoặc `medium` nếu quan trọng |

## Priority — suy ra từ impact

| Điều kiện | Priority |
|-----------|----------|
| `Revenue`, hoặc đang chặn một việc `Revenue` | `high` |
| `Profit` | `medium` |
| `Operations` quan trọng: platform, incident, go-live, blocker nhiều người/team, quy trình cốt lõi | `medium` |
| `Operations` thường/nội bộ/routine | `low` |

`urgent` chỉ dùng khi owner nói rõ khẩn cấp/ngay lập tức hoặc production incident.

## Work labels optional

| Nhãn | Màu | Khi nào dùng |
|------|-----|--------------|
| `vận-hành-kho` | orange | Kho / tồn / xuất-nhập-chuyển kho, kiểm kê, IMEI/SKU, bảo hành, đổi trả/RMA, sửa chữa |
| `dev` | blue | Build phần mềm thật: web/app/API/module, tích hợp, code |
| `data-ai` | purple | Data & AI: pipeline, dữ liệu, analytics, model/LLM, báo cáo số liệu |
| `qa` | green | Test / kiểm thử / verify / kiểm tra / rà soát kết quả |
| `tài-liệu` | brown | Soạn tài liệu / hướng dẫn / quy trình-SOP / đào tạo / chuẩn hóa |
| `nội-dung` | pink | Sản xuất nội dung: bài viết, video, banner, social, SEO, kịch bản, hình ảnh, thiết kế đồ họa |
| `kế-toán-vận-hành` | yellow | Kế toán vận hành: đối soát, phiếu thu, hóa đơn, công nợ, thanh toán |
| `đối-tác` | gray | Quan hệ đối tác/hãng: NPP, NCC, ACER, NVIDIA, hợp tác |

## Cách chọn

1. Chọn impact tag theo tác động kinh doanh, không theo phòng ban.
2. Set priority theo impact.
3. Chọn tối đa 1 work label theo động từ chính nếu cần lọc thêm.
4. Khi task vừa là nội dung/vận hành vừa phục vụ fanpage/campaign/kênh bán → impact là `Revenue`, work label thường là `nội-dung`.

## Ví dụ

| Task | labels[] | priority |
|------|----------|----------|
| Setup rule/skills đăng bài fanpage GearVN, lịch không chồng, brand voice, policy guideline | `["Revenue","nội-dung"]` | `high` |
| Đối soát phiếu thu để tránh thất thoát tiền | `["Revenue","kế-toán-vận-hành"]` | `high` |
| Tối ưu P&L/rebate để giảm chi phí | `["Profit","kế-toán-vận-hành"]` | `medium` |
| Fix tool nội bộ đang chặn go-live nhiều team | `["Operations","dev"]` | `medium` |
| Viết SOP/checklist nội bộ | `["Operations","tài-liệu"]` | `low` |

## Seed master label

Nếu runtime chưa có impact labels, owner cần tạo/seed:

```sql
INSERT OR IGNORE INTO labels (name, color) VALUES
  ('Revenue', 'green'),
  ('Profit', 'blue'),
  ('Operations', 'gray');
```
