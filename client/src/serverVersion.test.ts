import { afterEach, describe, expect, it, vi } from "vitest";
import { noteServerVersion, onServerVersionChange, resetServerVersion } from "./serverVersion";

afterEach(() => resetServerVersion());

describe("server version", () => {
  it("stays quiet while the version stays the same", () => {
    const listener = vi.fn();
    const stop = onServerVersionChange(listener);
    noteServerVersion("0.1.7");
    noteServerVersion("0.1.7");
    noteServerVersion(null);
    expect(listener).not.toHaveBeenCalled();
    stop();
  });

  it("tells listeners once when the server reports a new version", () => {
    const listener = vi.fn();
    const stop = onServerVersionChange(listener);
    noteServerVersion("0.1.7");
    noteServerVersion("0.1.8");
    noteServerVersion("0.1.8");
    expect(listener).toHaveBeenCalledOnce();
    stop();
    noteServerVersion("0.1.9");
    expect(listener).toHaveBeenCalledOnce();
  });
});
