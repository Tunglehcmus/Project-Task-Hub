---
name: task-tag
hard_binding: true
assigned_agent: talent-task-de
tools: [create_task, update_task, find_master, list_tasks]
description: Chọn & gắn nhãn impact bắt buộc khi tạo/cập nhật task — luôn xác định một tag Revenue, Profit, hoặc Operations; suy ra priority từ impact; có thể thêm tối đa một nhãn loại việc chuẩn. Áp dụng qua labels[] của create_task/update_task; đối chiếu bằng find_master{kind:"label"}; lọc bằng list_tasks{label:"Revenue"}.
---

# task-tag — Impact tag + nhãn loại việc

Phụ trợ cho `task-create` / `task-update`: sau khi có `title`, luôn xác định **1 impact tag** để gắn vào `labels[]`, rồi suy ra `priority`. Nguồn đầy đủ: `agent-config/talent-task-de/TAGS.md`.

## Luật bắt buộc

- Luôn gắn đúng **1 impact tag**: `Revenue`, `Profit`, hoặc `Operations`.
- `priority` phải suy ra từ impact, không suy từ cảm giác "gấp" chung chung.
- Tổng `labels[]` tối đa **2 nhãn/task**: 1 impact tag + tối đa 1 nhãn loại việc cũ nếu thật sự hữu ích.
- Không rõ tác động? Mặc định `Operations` + `priority:"low"` thay vì bỏ tag.
- Trước khi ghi, nếu chưa chắc label đã tồn tại trong DB, gọi `find_master{kind:"label"}`. Nếu thiếu `Revenue`/`Profit`/`Operations`, báo owner seed master label; không bịa label khác.

## Impact tag

| Tag | Dùng khi task tác động tới |
|-----|-----------------------------|
| `Revenue` | Tăng/giữ doanh thu, mở bán/chạy campaign, giữ kênh bán hoạt động, chống thất thoát tiền/đơn, hoặc đang chặn một việc Revenue. |
| `Profit` | Tăng lợi nhuận bằng cắt chi phí, giảm hao hụt, tối ưu margin/chiết khấu/giá vốn, tối ưu nguồn lực. |
| `Operations` | Giữ hệ thống chạy, nền tảng, quy trình nội bộ, vận hành thường ngày, documentation, meeting, cleanup, hỗ trợ nội bộ. |

## Priority suy ra từ impact

| Điều kiện | Priority |
|-----------|----------|
| Impact là `Revenue`, hoặc task đang chặn việc `Revenue` | `high` |
| Impact là `Profit` | `medium` |
| Impact là `Operations` nhưng quan trọng: hệ thống/nền tảng, incident, go-live, blocker nhiều người/team, quy trình cốt lõi | `medium` |
| Impact là `Operations` thường/nội bộ/routine | `low` |

`urgent` chỉ dùng khi owner nói rõ khẩn cấp/ngay lập tức hoặc đang incident production; nếu không, giữ đúng bảng trên.

## Nhãn loại việc optional

Sau khi đã chọn impact tag, có thể thêm **tối đa 1** nhãn loại việc nếu giúp lọc tốt hơn:

| Nhãn | Dùng cho |
|------|----------|
| `vận-hành-kho` | kho · nhập/xuất/chuyển kho · kiểm kê · tồn · IMEI/SKU · bảo hành · đổi trả/RMA · sửa chữa |
| `dev` | build phần mềm thật: web/app/API/module · tích hợp · code · lập trình |
| `data-ai` | data · dữ liệu · pipeline · analytics · model/LLM · AI |
| `qa` | test · kiểm thử · verify · kiểm tra · rà soát kết quả |
| `tài-liệu` | soạn tài liệu · hướng dẫn · quy trình/SOP · đào tạo · chuẩn hóa |
| `nội-dung` | bài viết · video · banner · social · SEO · kịch bản · hình ảnh · thiết kế đồ họa |
| `kế-toán-vận-hành` | đối soát · phiếu thu · hóa đơn · công nợ · thanh toán · kế toán vận hành |
| `đối-tác` | quan hệ đối tác/hãng: NPP · NCC · ACER · NVIDIA · hợp tác |

Nếu nhiều nhãn loại việc cùng đúng, giữ **1 nhãn sát động từ chính nhất**. Impact tag không bị thay thế bởi nhãn loại việc.

## Quy trình chọn nhãn

1. Đọc task và xác định tác động kinh doanh chính.
2. Chọn đúng 1 impact tag theo bảng `Revenue`/`Profit`/`Operations`.
3. Set `priority` theo bảng priority suy ra từ impact.
4. Nếu cần lọc theo loại việc, thêm tối đa 1 nhãn loại việc.
5. Gọi `find_master{kind:"label"}` khi phân vân tên label hoặc trước khi lần đầu dùng impact tag trong runtime.
6. Gọi `create_task`/`update_task` với `labels:[impactTag, optionalWorkLabel]` và `priority`.

## Tie-break

- Task hỗ trợ kênh bán, campaign, fanpage chính, listing, booking đơn, giữ doanh thu không rơi → `Revenue` dù động từ là nội dung/vận hành.
- Task chống thất thoát tiền/đơn, sai lệch thanh toán, mất đơn, thu hồi tiền → `Revenue`.
- Task giảm chi phí, tối ưu margin, tối ưu P&L, rebate, giá vốn, nhân sự/công cụ để giảm cost → `Profit`.
- Task giữ nền tảng/hệ thống chạy, quy trình nội bộ, phân quyền, tài liệu, họp, checklist, dọn dữ liệu → `Operations`.
- Build phần mềm cho nghiệp vụ vẫn có nhãn loại việc `dev`, nhưng impact có thể là `Revenue`, `Profit`, hoặc `Operations` tùy kết quả kinh doanh.
- Không dùng phòng ban làm impact. "Marketing" không tự động là `Revenue`; chỉ là `Revenue` khi liên quan doanh thu/kênh bán/campaign.

## Gọi tool

- Gắn khi tạo: `create_task{title:..., labels:["Revenue","nội-dung"], priority:"high"}`.
- Sửa nhãn: `update_task{task_id:..., labels:["Operations","tài-liệu"], priority:"low"}` — `labels` thay TOÀN BỘ nhãn của task.
- Phân vân tên/biến thể: `find_master{kind:"label"}` rồi dùng đúng tên/id.
- Lọc theo impact: `list_tasks{label:"Revenue"}`.

## Hàng rào cứng

Nhãn ngoài master label hiện có → tool trả `isError:true`. Khi gặp lỗi thiếu label:

1. Không lặp lại cùng payload.
2. Gọi `find_master{kind:"label"}`.
3. Nếu thiếu `Revenue`/`Profit`/`Operations`, báo owner cần seed master label trước khi agent có thể gắn impact tag.

## Ví dụ

- "Setup rule/skills vận hành đăng bài fanpage chính GearVN, lịch không chồng, brand voice, tag, policy guideline" → `labels:["Revenue","nội-dung"]`, `priority:"high"` vì kênh fanpage/campaign có thể giữ/chặn doanh thu.
- "Đối soát phiếu thu tháng 5, tránh thất thoát tiền" → `labels:["Revenue","kế-toán-vận-hành"]`, `priority:"high"`.
- "Tối ưu rebate / P&L allocation để giảm chi phí" → `labels:["Profit","kế-toán-vận-hành"]`, `priority:"medium"`.
- "Fix dashboard vận hành đang chặn go-live nhiều team" → `labels:["Operations","dev"]`, `priority:"medium"`.
- "Viết SOP nội bộ cách đặt lịch họp tuần" → `labels:["Operations","tài-liệu"]`, `priority:"low"`.
- "Implement booking flow ảnh hưởng checkout/bán hàng" → `labels:["Revenue","dev"]`, `priority:"high"`.

## KHÔNG làm

- KHÔNG tạo label mới qua agent path. KHÔNG dùng nhãn ngoài master data.
- KHÔNG bỏ impact tag. Mỗi task phải có 1 trong `Revenue`/`Profit`/`Operations`.
- KHÔNG gắn hơn 2 label/task.
- KHÔNG để priority mâu thuẫn với impact.
