# NTA Task — Android app + widget màn hình chính

Ứng dụng Android **gốc (native Kotlin)** cho hệ thống Task Management (`project-task-hub.pages.dev`).
Mục tiêu: theo dõi — cập nhật — nhắc việc ngay trên **màn hình chính** OPPO Find N5
(ColorOS / Android 15) bằng **widget**, không cần mở trình duyệt.

- **Gói:** `net.nta7.taskwidget` · **Phiên bản:** 1.0 (versionCode 1)
- **APK thành phẩm (đã ký):** [`dist/NTA-Task-v1.0.apk`](dist/NTA-Task-v1.0.apk) — 9.1 MB
- **minSdk 26 → targetSdk 35** (chạy tốt trên ColorOS 15 của Find N5; tương thích Android 8.0+)

| Hôm nay | Công việc | Dòng thời gian | Cài đặt | Chi tiết |
|---|---|---|---|---|
| ![](docs/qc/01-today.png) | ![](docs/qc/02-tasks.png) | ![](docs/qc/03-calendar.png) | ![](docs/qc/04-settings.png) | ![](docs/qc/07-detail-fixed.png) |

> Ảnh chụp thật từ emulator Android 15, chạy với dữ liệu thật của Worker API.

---

## 1. Tính năng

**App (4 tab + màn chi tiết):**
- **Hôm nay** — số liệu nhanh (Quá hạn / Hôm nay / Đang làm / Tổng mở) + danh sách việc nhóm theo *Quá hạn · Hôm nay · Sắp tới · Không có hạn* + ô **thêm việc nhanh**.
- **Công việc** — toggle **Danh sách / Bảng (Kanban)**. Danh sách: lọc trạng thái (Đang mở / Chưa làm / Đang làm / Xong / Đã huỷ). Bảng: 4 cột Kanban theo trạng thái, cuộn ngang. Nút ✓ hoàn thành ngay trên thẻ.
- **Lịch** — toggle **Tháng / 2 tuần**. *Tháng*: lưới lịch, chấm màu theo dự án trên ngày đến hạn, hôm nay highlight, chạm ngày → việc của ngày. *2 tuần*: dòng thời gian (cột Quá hạn + 14 ngày theo hạn).
- **Cài đặt** — nhập máy chủ + token, đồng bộ, **trợ giúp chạy nền ColorOS**, **nút thêm widget** ra màn hình chính.
- **Chi tiết** — đầy đủ trạng thái, ưu tiên, **chip Dự án · PIC · Phòng ban · Tag** (màu quy ước), hạn, checklist/việc con, mô tả + nút **Bắt đầu / Hoàn thành / Mở lại / Huỷ** + **Mở web**.
- **Thẻ việc** (mọi view) hiển thị **chip màu**: Dự án · PIC (avatar) · Phòng ban · Tag — đúng bảng màu của dashboard web.

**2 widget màn hình chính (Jetpack Glance):**
- **Tổng quan** — 3 ô số liệu (Quá hạn / Hôm nay / Đang làm) + danh sách việc (kèm **chip màu** dự án/phòng ban/tag), nút **↻ làm mới**, chạm việc để mở app, nút **✓** hoàn thành ngay trên widget.
- **Lịch việc · 2 tuần** — timeline gom nhóm *Quá hạn / Hôm nay / Sắp tới*, chip màu, cùng các thao tác như trên.
- Cả hai widget **focus 2 tuần**: vài việc quá hạn gần nhất + mọi việc đến hạn trong 14 ngày (không bị backlog quá hạn lấn át).

**Nhắc việc (reminder):**
- `WorkManager` chạy nền mỗi ~30 phút: kéo dữ liệu mới → cập nhật widget → bắn **thông báo** cho việc *quá hạn / đến hạn hôm nay* (có nút **Hoàn thành** ngay trên thông báo). Không trùng lặp.
- Tự lên lịch lại sau khi khởi động máy (`BootReceiver`).

---

## 2. Kiến trúc & công nghệ

| Lớp | Thư viện / cách làm |
|---|---|
| Ngôn ngữ / build | Kotlin 2.0.21 · AGP 8.7.3 · Gradle 8.11.1 · JDK 17 |
| UI | Jetpack **Compose** (BOM 2024.12.01) · Material 3 · Navigation Compose |
| Widget | Jetpack **Glance** 1.1.1 (`glance-appwidget`, `glance-material3`) |
| Nền / nhắc | **WorkManager** 2.9.1 + Notifications + Alarmless (quét theo chu kỳ) |
| Mạng | **OkHttp** 4.12 + **kotlinx.serialization** 1.7.3 |
| Lưu cấu hình | SharedPreferences (`Prefs`) — base URL + token + snapshot widget |

**Luồng dữ liệu:** `ApiClient` (OkHttp) → `TaskRepository` → (a) UI qua `AppViewModel`/StateFlow, (b) **snapshot** nén ghi vào SharedPreferences để **widget vẽ tức thì** (không gọi mạng trong `provideGlance`). `RefreshWorker` + nút ↻ là nơi làm tươi snapshot.

**Bản đồ mã nguồn** (`app/src/main/java/net/nta7/taskwidget/`):
```
data/      Models.kt  ApiClient.kt  TaskRepository.kt  Prefs.kt   (mạng + model + lưu trữ)
ui/        App.kt (nav+bottom bar)  AppViewModel.kt  *Screen.kt  Components.kt  Format.kt  theme/
widget/    OverviewWidget.kt  AgendaWidget.kt  WidgetActions.kt  WidgetCommon.kt   (Glance)
work/      Scheduler.kt  RefreshWorker.kt  Notifications.kt  Boot/CompleteReceiver  (nền)
util/      TimeText.kt (parse/định dạng ngày VN)  ColorOsBattery.kt (intents OPPO)
MainActivity.kt   (deep-link mở thẳng 1 task từ widget/thông báo)
```

---

## 3. Kết nối với hệ thống Task Management

App nói chuyện với Worker API bằng **Bearer token**:

```
Authorization: Bearer <TASK_API_TOKEN>
```

- **Địa chỉ máy chủ** mặc định: `https://project-task-hub.pages.dev` (đổi được trong Cài đặt).
- **Token**: dùng `TASK_API_TOKEN` (token chủ sở hữu — cùng token mà dashboard/API dùng).
  Lấy từ secret của Worker `task-management` (`wrangler secret list`), hoặc người phụ trách cấp.
- Các endpoint dùng: `GET /api/summary`, `GET /api/tasks`, `GET /api/tasks/:id`,
  `POST /api/tasks`, `POST /api/tasks/:id/complete|cancel`, `PATCH /api/tasks/:id`.

> Bảo mật: release **chỉ chạy HTTPS** (cleartext chỉ bật ở bản debug để test cục bộ). Token lưu trong SharedPreferences riêng của app (sandbox) và **bị loại khỏi cloud backup**.

---

## 4. Cài đặt lên OPPO Find N5

1. Chép `dist/NTA-Task-v1.0.apk` vào máy (USB / Drive / Telegram…).
2. Mở file → ColorOS hỏi quyền cài từ nguồn này → **Cho phép** → **Cài đặt**.
3. Mở app **NTA Task** → tab **Cài đặt**:
   - Địa chỉ máy chủ: `https://project-task-hub.pages.dev` (mặc định).
   - Token: dán `TASK_API_TOKEN` → **Lưu & Kiểm tra** (hiện "Đã kết nối: …").
4. Cho phép **thông báo** khi được hỏi (để nhận nhắc việc).

### Thêm widget ra màn hình chính
Giữ tay vào vùng trống màn hình chính → **Widget** → tìm **"NTA Task"** →
chọn **Tổng quan** hoặc **Lịch việc** → kéo ra màn hình. Có thể đặt cả hai.

### Để widget + nhắc việc chạy ổn định (QUAN TRỌNG trên ColorOS)
ColorOS hay "ngủ đông" app nền. Trong tab **Cài đặt** nhấn:
- **Tắt tối ưu pin** → chọn NTA Task → *Không tối ưu / Cho phép chạy nền*.
- **Tự khởi động** → bật cho NTA Task.

(Hoặc: Cài đặt hệ thống → Pin → *Mức tiêu thụ pin* → NTA Task → *Cho phép hoạt động nền*.)

---

## 5. Build từ mã nguồn

**Yêu cầu:** JDK 17, Android SDK (platform 35 + build-tools 35.0.0).

```bash
cd app/android
# (lần đầu) trỏ SDK: tạo local.properties với  sdk.dir=/path/to/Android/sdk
./gradlew :app:assembleDebug          # APK debug (có cleartext để test cục bộ)
./gradlew :app:assembleRelease        # APK release ĐÃ KÝ -> app/build/outputs/apk/release/
./gradlew :app:testDebugUnitTest      # unit test (13 test)
./gradlew :app:lintDebug              # lint
```

**Ký release:** dùng `keystore.properties` (đã .gitignore) ở thư mục `app/android/`:
```
storeFile=nta-task-release.jks
storePassword=…
keyAlias=nta-task
keyPassword=…
```
Tạo keystore mới (nếu cần):
```bash
keytool -genkeypair -v -keystore nta-task-release.jks -alias nta-task \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass <pw> -keypass <pw> -dname "CN=NTA Task, O=NTA, C=VN"
```
> ⚠️ Giữ kỹ file `.jks` + mật khẩu: muốn **cập nhật** app sau này phải ký bằng **đúng key này**. Không commit keystore.

---

## 6. Kết quả QC (đã chạy 2 vòng)

**Vòng 1 — build tĩnh** (`./gradlew assembleDebug assembleRelease testDebugUnitTest lintDebug`):
- ✅ Build debug + **release (đã ký)** thành công · APK release 9.1 MB, `apksigner verify` OK.
- ✅ 13/13 unit test pass (parse ngày + giải mã model theo đúng hợp đồng API).
- ✅ lint-vital release sạch (chỉ còn cảnh báo vô hại: deprecation, có bản thư viện mới hơn).
- ✅ Manifest đúng: 2 widget receiver (exported), launcher activity, quyền tối thiểu.

**Review đối kháng (5 chiều, multi-agent):** 0 lỗi thật được xác nhận (1 nghi vấn đã bị bác bỏ chính xác).

**Vòng 2 — chạy thật trên emulator Android 15 + Worker cục bộ (dữ liệu seed thật):**
- ✅ Cài + mở app **không crash**; 5 màn hình render dữ liệu thật qua HTTP.
- ✅ Đọc: `GET /api/summary`, `/api/tasks`, `/api/tasks/:id` → 200.
- ✅ Ghi: nhấn **Hoàn thành** → `POST /api/tasks/2/complete 200`, DB đổi `active 3→2, done 1→2`.
- ✅ `RefreshWorker` chạy nền **SUCCESS**; 2 widget provider được hệ thống đăng ký.
- 🐞→✅ **Bắt + sửa 1 lỗi thật**: endpoint chi tiết trả `checklist/subtasks` dạng **mảng** (khác list trả `{total,done}`) làm màn chi tiết kẹt loading → đã thêm `ProgressSerializer` đọc cả 2 dạng + test hồi quy.
- ✅ APK **release** (HTTPS-only) cài + mở chạy đúng (màn "Chưa kết nối" khi chưa nhập token).

Ảnh chụp QC: thư mục [`docs/qc/`](docs/qc/).

---

## 7. Giới hạn đã biết
- **Render widget trên màn hình chính** không tự động hoá được trên emulator headless (không có host để gắn widget) → đã xác minh: provider đăng ký + pipeline snapshot + cùng mã dữ liệu render đúng trong app. Việc đặt widget là 1 thao tác trên máy thật (mục 4).
- Nhắc việc dựa trên chu kỳ WorkManager (~30') để bền với ColorOS — không phải báo đúng từng phút.
