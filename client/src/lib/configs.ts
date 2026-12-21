import { useQuery } from "@tanstack/react-query";
import { authedFetch } from "../api/utils";

interface Configs {
  disableSignup: boolean;
  mapboxToken: string;
  liteDashboard: boolean;
  /** Label of the OpenID Connect login button; null when the server has none configured. */
  oidcProviderName?: string | null;
  oidcIssuer?: string | null;
}

export function useConfigs() {
  const { data, isLoading, error } = useQuery<Configs>({
    queryKey: ["configs"],
    queryFn: () => authedFetch<Configs>("/config"),
  });

  return {
    configs: data,
    isLoading,
    error,
  };
}
