import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  banUser: vi.fn(),
  unbanUser: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  detail: { data: undefined as unknown },
}));

vi.mock("next-intl", () => ({ useExtracted: () => (message: string) => message }));
vi.mock("@/lib/auth", () => ({ authClient: { admin: { banUser: mocks.banUser, unbanUser: mocks.unbanUser } } }));
vi.mock("@/lib/userStore", () => ({ userStore: { getState: () => ({ user: { id: "admin-user" } }) } }));
vi.mock("@/components/ui/sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock("@/app/settings/organization/components/RoleSelect", () => ({ RoleSelect: () => null }));
vi.mock("@/api/admin/hooks/useAdminOrganizations", () => ({
  useAdminOrganizationMember: () => mocks.detail,
  useUpdateAdminOrganizationMember: () => ({ mutateAsync: vi.fn(async () => ({})) }),
  useDeleteAdminOrganizationMember: () => ({ mutateAsync: vi.fn() }),
}));

import { EditOrganizationMemberDialog } from "./EditOrganizationMemberDialog";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.banUser.mockResolvedValue({});
  mocks.unbanUser.mockResolvedValue({});
  vi.stubEnv("TZ", "America/Los_Angeles");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const HOUR = 60 * 60 * 1000;

function renderBannedMember(expiresInMs: number) {
  mocks.detail.data = {
    user: {
      id: "banned-user",
      name: "Banned User",
      email: "banned@example.com",
      role: "user",
      banned: true,
      banReason: "spam",
      banExpires: new Date(Date.now() + expiresInMs).toISOString(),
    },
    membership: { id: "member-1", role: "member", hasRestrictedSiteAccess: false, siteIds: [] },
    sites: [],
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EditOrganizationMemberDialog organizationId="org-1" memberId="member-1" open onOpenChange={vi.fn()} />
    </QueryClientProvider>
  );
}

const save = async () => fireEvent.click(await screen.findByRole("button", { name: "Save changes" }));

it.each([
  ["still running", 48 * HOUR],
  ["already over", -48 * HOUR],
])("leaves an untouched temporary ban alone when it is %s", async (_, expiresInMs) => {
  renderBannedMember(expiresInMs);
  await save();

  await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledOnce());
  expect(mocks.toastError).not.toHaveBeenCalled();
  expect(mocks.banUser).not.toHaveBeenCalled();
  expect(mocks.unbanUser).not.toHaveBeenCalled();
});

it("keeps the exact expiry when only the reason changes", async () => {
  // The second 01:30 of the night the clocks go back, plus seconds the picker cannot hold.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-30T09:30:45Z") });
  renderBannedMember(48 * HOUR);
  fireEvent.change(await screen.findByLabelText("Reason"), { target: { value: "abuse" } });
  await save();

  await waitFor(() => expect(mocks.banUser).toHaveBeenCalledOnce());
  const { banReason, banExpiresIn } = mocks.banUser.mock.calls[0][0];
  expect(banReason).toBe("abuse");
  expect(banExpiresIn).toBe((48 * HOUR) / 1000);
});

it("lifts the ban when the switch is turned off", async () => {
  renderBannedMember(48 * HOUR);
  fireEvent.click(await screen.findByRole("switch", { name: "Ban user" }));
  await save();

  await waitFor(() => expect(mocks.unbanUser).toHaveBeenCalledWith({ userId: "banned-user" }));
  expect(mocks.banUser).not.toHaveBeenCalled();
});
