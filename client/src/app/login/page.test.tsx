import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(),
  assign: vi.fn(),
  setUser: vi.fn(),
}));

vi.mock("next-intl", () => ({ useExtracted: () => (message: string) => message }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/auth/SocialButtons", () => ({ SocialButtons: () => null, useOidcSignInError: () => undefined }));
vi.mock("@/components/auth/Turnstile", () => ({ Turnstile: () => null }));
vi.mock("@/components/auth/TwoFactorStep", () => ({
  TwoFactorStep: ({ onVerified }: { onVerified: (user: { id: string }) => void }) => (
    <button onClick={() => onVerified({ id: "user-1" })}>Verify</button>
  ),
}));
vi.mock("../../components/RybbitLogo", () => ({ RybbitTextLogo: () => null }));
vi.mock("../../components/SpinningGlobe", () => ({ SpinningGlobe: () => null }));
vi.mock("../../hooks/useSetPageTitle", () => ({ useSetPageTitle: () => {} }));
vi.mock("../../lib/auth", () => ({ authClient: { signIn: { email: mocks.signIn } } }));
vi.mock("../../lib/configs", () => ({ useConfigs: () => ({ configs: undefined, isLoading: false }) }));
vi.mock("../../lib/userStore", () => ({ userStore: { setState: mocks.setUser } }));

import Page from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("location", { ...window.location, assign: mocks.assign });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("login with two-factor on", () => {
  it("asks for the code, then loads the dashboard with a document navigation", async () => {
    mocks.signIn.mockResolvedValue({ data: { twoFactorRedirect: true }, error: null });
    render(<Page />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "user@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Login" }));
    });
    expect(mocks.assign).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(mocks.setUser).toHaveBeenCalledWith({ user: { id: "user-1" } });
    expect(mocks.assign).toHaveBeenCalledWith("/");
  });
});
