import { describe, expect, it } from "vitest";
import { isNewer, summarizeVersions } from "./version";

describe("versions", () => {
  it("compares like the server does", () => {
    expect(isNewer("0.1.11", "0.1.9")).toBe(true);
    expect(isNewer("0.1.9", "0.1.11")).toBe(false);
    expect(isNewer("1.0.0", "1.0.0-beta.2")).toBe(true);
    expect(isNewer("1.0.0-beta.10", "1.0.0-beta.2")).toBe(true);
    expect(isNewer("1.0.0", "1.0.0")).toBe(false);
  });

  it("says up to date only when the window, server and release agree", () => {
    expect(summarizeVersions("0.1.11", "0.1.11", "0.1.11")).toMatchObject({ loaded: "0.1.11", serverHasOther: null, upToDate: true });
  });

  it("reports the loaded version when the window is behind the server", () => {
    expect(summarizeVersions("0.1.10", "0.1.11", "0.1.11")).toMatchObject({
      loaded: "0.1.10",
      serverHasOther: "0.1.11",
      serverIsLatest: true,
      upToDate: false,
    });
  });

  it("reports a release the server doesn't have yet", () => {
    expect(summarizeVersions("0.1.10", "0.1.10", "0.1.11")).toMatchObject({ serverHasOther: null, newerRelease: "0.1.11", upToDate: false });
  });

  it("uses the server's version for a development build", () => {
    expect(summarizeVersions("dev", "0.1.11", null)).toMatchObject({ loaded: "0.1.11", serverHasOther: null, upToDate: false });
  });
});
