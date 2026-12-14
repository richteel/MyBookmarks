import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = { needRefresh: false };
const setNeedRefresh = vi.fn((value: boolean) => {
  state.needRefresh = value;
});
const updateServiceWorker = vi.fn(async () => undefined);

vi.mock("virtual:pwa-register/preact", () => ({
  useRegisterSW: () => ({
    needRefresh: [state.needRefresh, setNeedRefresh],
    offlineReady: [false, vi.fn()],
    updateServiceWorker,
  }),
}));

const { UpdateNotice } = await import("./UpdateNotice");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("UpdateNotice", () => {
  it("shows nothing while no new version is waiting", () => {
    state.needRefresh = false;
    const { container } = render(<UpdateNotice />);
    expect(container.textContent).toBe("");
  });

  it("offers a reload that switches to the waiting version", () => {
    state.needRefresh = true;
    render(<UpdateNotice />);
    expect(screen.getByRole("status").textContent).toContain("A new version of MyBookmarks is ready");
    vi.useFakeTimers();
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    try {
      fireEvent.click(screen.getByRole("button", { name: "Reload" }));
      expect(updateServiceWorker).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(3000);
      expect(reload).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("can be put off until later", () => {
    state.needRefresh = true;
    render(<UpdateNotice />);
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(setNeedRefresh).toHaveBeenCalledWith(false);
    expect(updateServiceWorker).not.toHaveBeenCalled();
  });
});
