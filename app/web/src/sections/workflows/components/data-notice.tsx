import { Database } from "lucide-react";

/**
 * Real-data notice. Runs come from two real sources: the live read-back of
 * tasks task-de wrote into D1, and the manual "Tiếp nhận" intake (paste →
 * create real tasks, read back to confirm). Not mock data.
 */
export function DataNotice() {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-dashed border-success/40 bg-success/5 px-3.5 py-2.5 text-xs text-muted-foreground">
      <Database size={15} className="mt-0.5 shrink-0 text-success" />
      <p>
        <span className="font-medium text-foreground">Dữ liệu thật.</span> Console
        hiển thị run thật từ hai nguồn: (1) đọc lại task mà GoClaw{" "}
        <code className="text-primary">task-de</code> đã ghi vào D1, và (2) run{" "}
        <b>Tiếp nhận</b> — bạn dán action items, hệ tạo task thật rồi đọc lại để
        xác nhận. Trạng thái “cần duyệt” / “lỗi” phản ánh kết quả thật từng dòng.
        Token GoClaw chỉ chạy phía server, không ra trình duyệt.
      </p>
    </div>
  );
}
