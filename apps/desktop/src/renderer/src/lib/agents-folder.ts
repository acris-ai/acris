// Reads and changes the folder where the app creates new agents. Agents themselves can be anywhere.
import { useQuery, useQueryClient } from "@tanstack/react-query";

export function useAgentsFolder() {
  return useQuery({ queryKey: ["agents-folder"], queryFn: () => window.acris.agentsFolder(), staleTime: Infinity });
}

export function useChangeAgentsFolder() {
  const queryClient = useQueryClient();
  return async (path: string) => {
    await window.acris.setAgentsFolder(path);
    await queryClient.invalidateQueries({ queryKey: ["agents-folder"] });
  };
}
