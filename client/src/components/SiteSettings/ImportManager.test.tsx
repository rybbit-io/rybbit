import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({ useExtracted: () => (message: string) => message }));
vi.mock("@/lib/store", () => ({ getTimezone: () => "Asia/Tokyo" }));
vi.mock("@/components/DisabledOverlay", () => ({
  DisabledOverlay: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/api/admin/hooks/useImport", () => ({
  isImportRunning: () => false,
  useGetSiteImports: () => ({
    data: {
      data: [
        {
          importId: "import-1",
          platform: "umami",
          importedEvents: 10,
          skippedEvents: 0,
          invalidEvents: 0,
          startedAt: "2026-03-01 20:30:00.123",
          completedAt: "2026-03-01 20:31:00.456",
        },
      ],
    },
    isLoading: false,
    error: null,
  }),
  useCreateSiteImport: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteSiteImport: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { ImportManager } from "./ImportManager";

afterEach(cleanup);

it("shows when an import started in the selected timezone", () => {
  render(<ImportManager siteId={1} disabled={false} />);

  expect(screen.getByText("Mar 02, 2026 05:30")).toBeTruthy();
});
