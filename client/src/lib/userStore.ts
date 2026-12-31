import { User } from "better-auth";
import { create } from "zustand";
import { authClient } from "./auth";

export const userStore = create<{
  user: User | null;
  isPending: boolean;
  setSession: (user: User) => void;
  setIsPending: (isPending: boolean) => void;
}>(set => ({
  user: null,
  isPending: true,
  setSession: user => set({ user }),
  setIsPending: isPending => set({ isPending }),
}));

// The server also loads this module to render pages. The visitor's cookies are not available
// here, and the relative API URL of the self-hosted images only resolves in a browser.
if (typeof window !== "undefined") {
  authClient.getSession().then(({ data: session }) => {
    userStore.setState({
      user: session?.user,
      isPending: false,
    });
  });
}
