// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { Library } from "../bookmarks/library";
import { createAccountKeys } from "../vault/crypto";
import { Vault } from "../vault/engine";
import { FakeServer, testUserId } from "../vault/fakeServer";
import { LocalStore } from "../vault/store";
import { countSensitive, exportTree, toBrowserHtml } from "./exporter";
import { convertOldNote, parseAny, parseOldExport } from "./parsers";
import { applyImport, planImport } from "./plan";

const OLD = JSON.stringify({
  tabs: JSON.stringify([{ id: "tab_1", title: "Network" }, { id: "tab_2", title: "Travel" }]),
  bookmarks: [
    { id: "bookmark_1", tab_id: "tab_1", parent_id: "", title: "Switches", url: "", note: "", target: "_blank" },
    { id: "bookmark_2", tab_id: "tab_1", parent_id: "bookmark_1", title: "Netgear", url: "https://www.netgear.com/", note: "Admin<br>pw: <span style=\"display:none\">s3cret</span>", target: "_blank" },
    { id: "bookmark_3", tab_id: "tab_1", parent_id: "", title: "Router", url: "http://router.example/", note: "Main router", target: "_blank" },
    { id: "bookmark_4", tab_id: "tab_2", parent_id: "", title: "Maps", url: "https://maps.example/", note: "", target: "_blank" },
    { id: "bookmark_5", tab_id: "tab_2", parent_id: "bookmark_4", title: "Trip plan", url: "https://trip.example/", note: "", target: "_blank" },
  ],
});

async function freshVault() {
  const { keys } = await createAccountKeys("import test pass", { alg: "argon2id", memoryKiB: 1024, iterations: 1, parallelism: 1 });
  const vault = new Vault("user", await LocalStore.open(testUserId()), new FakeServer().api(), keys);
  await vault.load();
  return vault;
}

describe("old notes", () => {
  it("splits the first line into the short note and converts hidden spans", () => {
    expect(convertOldNote("Main router\nSecond line")).toMatchObject({ shortNote: "Main router", note: "Second line" });
    const c = convertOldNote('pw: <span style="display:none">x</span>');
    expect(c.converted).toBe(true);
    expect(c.shortNote).toBe("");
    expect(c.note).toBe("pw: ||x||");
  });
});

describe("import", () => {
  it("parses the old format, including JSON-in-a-string lists and items that are both a link and a folder", () => {
    const tree = parseOldExport(OLD, "old.json");
    expect(tree.tabs.map((t) => t.title)).toEqual(["Network", "Travel"]);
    const travel = tree.tabs[1]!.children;
    expect(travel[0]).toMatchObject({ kind: "folder", title: "Maps" });
    expect((travel[0] as { children: { title: string }[] }).children.map((c) => c.title)).toEqual(["Maps", "Trip plan"]);
  });

  it("imports, then importing the same file again adds nothing, and changed notes are offered", async () => {
    const vault = await freshVault();
    const tree = parseAny(OLD, "old.json");
    let plan = planImport(new Library(vault), [tree]);
    expect(plan.entries.filter((e) => e.status === "new")).toHaveLength(4);
    const result = await applyImport(vault, new Library(vault), plan, new Set(plan.entries.map((e) => e.key)));
    expect(result).toMatchObject({ tabs: 2, added: 4 });

    const library = new Library(vault);
    const netgear = [...library.placements.values()].find((p) => p.data.title === "Netgear")!;
    expect(netgear.data.sensitive).toBe(true);
    expect(library.pathOf(netgear.data.parentId)).toBe("Network › Switches");

    plan = planImport(library, [parseAny(OLD, "old.json")]);
    expect(plan.entries.every((e) => e.status === "same")).toBe(true);

    const edited = OLD.replace("Main router", "Main router, upstairs");
    plan = planImport(library, [parseAny(edited, "newer.json")]);
    expect(plan.entries.filter((e) => e.status === "changed").map((e) => e.bookmark.title)).toEqual(["Router"]);
    vault.close();
  });

  it("round-trips through an export", async () => {
    const vault = await freshVault();
    const plan = planImport(new Library(vault), [parseAny(OLD, "old.json")]);
    await applyImport(vault, new Library(vault), plan, new Set(plan.entries.map((e) => e.key)));
    const file = exportTree(new Library(vault));
    expect(countSensitive(file)).toBe(1);
    expect(toBrowserHtml(file, false)).not.toContain("netgear");

    const other = await freshVault();
    const again = planImport(new Library(other), [parseAny(JSON.stringify(file), "export.json")]);
    await applyImport(other, new Library(other), again, new Set(again.entries.map((e) => e.key)));
    expect(new Library(other).placements.size).toBe(4);
    vault.close();
    other.close();
  });

  it("reads browser bookmark files", () => {
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p><DT><H3>Bar</H3><DL><p><DT><A HREF="https://a.example/" ADD_DATE="1700000000">A</A><DT><A HREF="javascript:void(0)">js</A></DL><p></DL>`;
    const tree = parseAny(html, "b.html");
    expect(tree.tabs[0]!.children[0]).toMatchObject({ kind: "folder", title: "Bar", children: [{ title: "A", url: "https://a.example/" }] });
  });
});
