import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { queryKeys } from "@/config/query-keys";
import { settingsService, type Settings } from "@/services/settings.service";

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: settingsService.get,
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: Settings) => settingsService.update(patch),
    onSuccess: () => {
      toast.success("Đã lưu cài đặt");
      qc.invalidateQueries({ queryKey: queryKeys.settings });
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
