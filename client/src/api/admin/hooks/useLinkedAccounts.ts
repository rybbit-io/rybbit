import { useQuery } from "@tanstack/react-query";
import { authClient } from "../../../lib/auth";

// The sign-in methods connected to the current user (password, OpenID Connect, ...)
export const useLinkedAccounts = (userId: string | undefined, enabled = true) => {
  return useQuery({
    // Keyed by user, so switching users (impersonation) never shows the previous list.
    queryKey: ["linked-accounts", userId],
    queryFn: async () => {
      const response = await authClient.listAccounts();
      if (response.error) {
        throw new Error(response.error.message);
      }
      return response.data;
    },
    enabled: enabled && !!userId,
  });
};
