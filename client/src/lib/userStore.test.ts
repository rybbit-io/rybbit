import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getSession = vi.hoisted(() => vi.fn());

vi.mock("./auth", () => ({ authClient: { getSession } }));

beforeEach(() => {
  vi.resetModules();
  getSession.mockResolvedValue({ data: { user: { id: "user-1" } } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("userStore", () => {
  it("does not request the session while rendering on the server", async () => {
    const { userStore } = await import("./userStore");

    expect(getSession).not.toHaveBeenCalled();
    expect(userStore.getState()).toMatchObject({ user: null, isPending: true });
  });

  it("loads the session in the browser", async () => {
    vi.stubGlobal("window", {});
    const { userStore } = await import("./userStore");

    expect(getSession).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(userStore.getState()).toMatchObject({ user: { id: "user-1" }, isPending: false }));
  });

  it("stops waiting when the visitor is signed out", async () => {
    vi.stubGlobal("window", {});
    getSession.mockResolvedValue({ data: null });
    const { userStore } = await import("./userStore");

    await vi.waitFor(() => expect(userStore.getState().isPending).toBe(false));
    expect(userStore.getState().user).toBeFalsy();
  });
});
