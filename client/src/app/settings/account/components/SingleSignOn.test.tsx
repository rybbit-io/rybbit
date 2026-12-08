import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SingleSignOn } from "./SingleSignOn";

const state = vi.hoisted(() => ({
  issuer: null as string | null,
  accounts: [] as { providerId: string; accountId: string }[],
}));

vi.mock("next-intl", () => {
  const t = (message: string, values?: Record<string, unknown>) =>
    values ? message.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? `{${key}}`)) : message;
  return { useExtracted: () => t };
});

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

vi.mock("../../../../lib/configs", () => ({
  useConfigs: () => ({ configs: { oidcProviderName: "Authentik", oidcIssuer: state.issuer } }),
}));

vi.mock("../../../../lib/auth", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "user-1" } } }), linkSocial: vi.fn() },
}));

vi.mock("../../../../api/admin/hooks/useLinkedAccounts", () => ({
  useLinkedAccounts: () => ({
    data: state.accounts,
    isSuccess: true,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

afterEach(cleanup);

describe("SingleSignOn", () => {
  const connected = [{ providerId: "oidc", accountId: "https://auth.example.com/#alice-sub" }];

  it("shows no connection as current until the server reports the provider's issuer", () => {
    state.issuer = null;
    state.accounts = connected;
    render(<SingleSignOn />);
    expect(screen.queryByText("Connected")).toBeNull();
    expect(screen.getByText("Couldn't check whether Authentik is connected.")).toBeTruthy();
    // Connecting makes the server retry a discovery that failed.
    expect(screen.getByRole("button", { name: "Connect Authentik" })).toHaveProperty("disabled", false);
  });

  it("offers Connect to someone who never connected, before the issuer is known", () => {
    state.issuer = null;
    state.accounts = [{ providerId: "credential", accountId: "user-1" }];
    render(<SingleSignOn />);
    expect(screen.queryByText(/Couldn't check/)).toBeNull();
    expect(screen.getByRole("button", { name: "Connect Authentik" })).toHaveProperty("disabled", false);
  });

  it("shows a connection made with the current provider as connected", () => {
    state.issuer = "https://auth.example.com/";
    state.accounts = connected;
    render(<SingleSignOn />);
    expect(screen.getByText("Connected")).toBeTruthy();
  });

  it("offers Connect again for a connection made with a previous provider", () => {
    state.issuer = "https://new-auth.example.com/";
    state.accounts = connected;
    render(<SingleSignOn />);
    expect(screen.queryByText("Connected")).toBeNull();
    expect(screen.getByRole("button", { name: "Connect Authentik" })).toHaveProperty("disabled", false);
  });
});
