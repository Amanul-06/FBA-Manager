import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "./api";
import type { Settings, User } from "./types";

/** One read hook for every endpoint. The path is the cache key. */
export const useData = <T>(path: string | null) => useQuery<T, ApiError>({ queryKey: [path], queryFn: () => api.get<T>(path!), enabled: path !== null });
export const useSettings = () => useData<Settings>("/settings").data;
export const useMe = () => useData<User>("/auth/me").data;
export const useCanEdit = () => { const m = useMe(); return m !== undefined && m.role !== "VIEWER"; };

/** Runs a change, then refreshes every screen, because one record can affect stock, profit and settlements at once. */
export function useChange<T = unknown>(fn: (input: any) => Promise<T>, done?: string) {
  const qc = useQueryClient();
  return useMutation<T, ApiError, any>({
    mutationFn: fn,
    onSuccess: async () => { if (done) toast.success(done); await qc.invalidateQueries(); },
    onError: (e) => { toast.error(e.message); },
  });
}
