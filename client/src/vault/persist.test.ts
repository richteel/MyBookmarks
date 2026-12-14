import { describe, expect, it, vi } from "vitest";
import { requestPersistentStorage } from "./persist";

const manager = (persisted: boolean, grant: boolean | Error) =>
  ({
    persisted: vi.fn(async () => persisted),
    persist: vi.fn(async () => {
      if (grant instanceof Error) {
        throw grant;
      }
      return grant;
    }),
  }) as unknown as StorageManager & { persist: ReturnType<typeof vi.fn> };

describe("requestPersistentStorage", () => {
  it("does not ask again when storage is already persistent", async () => {
    const storage = manager(true, false);
    expect(await requestPersistentStorage(storage)).toBe(true);
    expect(storage.persist).not.toHaveBeenCalled();
  });

  it("asks the browser and reports its answer", async () => {
    expect(await requestPersistentStorage(manager(false, true))).toBe(true);
    expect(await requestPersistentStorage(manager(false, false))).toBe(false);
  });

  it("returns false when the browser has no storage manager or the request fails", async () => {
    expect(await requestPersistentStorage(null)).toBe(false);
    expect(await requestPersistentStorage({} as StorageManager)).toBe(false);
    expect(await requestPersistentStorage(manager(false, new Error("denied")))).toBe(false);
  });
});
