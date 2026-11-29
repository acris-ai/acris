// Reads and changes the workspace folder the app shows.
import { useQuery, useQueryClient } from "@tanstack/react-query";

/** The workspace folder the app shows. It is null until the user picks one. */
export function useWorkspace() {
  return useQuery({ queryKey: ["workspace"], queryFn: () => window.acris.workspace(), staleTime: Infinity });
}

/** Points the main process at another folder and refetches everything, because every cached query belongs to the old one. */
export function useChangeWorkspace() {
  const queryClient = useQueryClient();
  return async (path: string) => {
    await window.acris.setWorkspace(path);
    await queryClient.invalidateQueries();
  };
}
