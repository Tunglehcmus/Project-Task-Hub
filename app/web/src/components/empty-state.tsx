import { Link } from "react-router-dom";
import { Inbox, SearchX, BookOpen } from "lucide-react";
import { Button } from "@/components/ui";

/** Friendly empty state for the board — guides first use or relaxing filters. */
export function EmptyState({
  filtered,
  onClear,
}: {
  filtered: boolean;
  onClear: () => void;
}) {
  if (filtered) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card/40 py-16 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-muted text-muted-foreground">
          <SearchX size={26} />
        </span>
        <div>
          <p className="font-medium">Không có việc khớp bộ lọc</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Thử nới bộ lọc, hoặc xóa để xem tất cả.
          </p>
        </div>
        <Button variant="outline" onClick={onClear}>
          Xóa bộ lọc
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card/40 py-16 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary">
        <Inbox size={26} />
      </span>
      <div>
        <p className="font-medium">Chưa có công việc nào</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          Thêm việc bằng ô <b>“Thêm task nhanh”</b> ở trên — chỉ cần tiêu đề. Gắn
          nhanh thông tin bằng ký hiệu:
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-1.5 text-xs">
        {[
          ["#dự-án", "dự án"],
          ["+người", "giao ai"],
          ["@nhãn", "nhãn"],
          ["^bộ-phận", "bộ phận"],
          ["p1", "ưu tiên"],
          ["mai", "hạn"],
        ].map(([sym, hint]) => (
          <span
            key={sym}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5"
            title={hint}
          >
            <code className="text-primary">{sym}</code>
            <span className="text-muted-foreground">{hint}</span>
          </span>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Ví dụ: <code className="text-primary">Làm slide #alpha +Việt p1 thứ 6</code>
      </p>
      <Link to="/guide">
        <Button variant="outline">
          <BookOpen size={14} /> Xem hướng dẫn
        </Button>
      </Link>
    </div>
  );
}
