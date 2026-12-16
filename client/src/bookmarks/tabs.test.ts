import { describe, expect, it } from "vitest";
import { planTabMove } from "./library";

const tabs = (...positions: string[]) => positions.map((position, i) => ({ id: `t${i}`, position, editable: true }));
const order = (list: { id: string; position: string }[], plan: Map<string, string>) =>
  list.map((t) => ({ id: t.id, position: plan.get(t.id) ?? t.position })).sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0)).map((t) => t.id);

describe("moving a tab", () => {
  it("changes only the moved tab when there's room", () => {
    const list = tabs("a", "b", "c", "d");
    const plan = planTabMove(list, "t3", "t1");
    expect([...plan.keys()]).toEqual(["t3"]);
    expect(order(list, plan)).toEqual(["t0", "t3", "t1", "t2"]);
  });

  it("moves to the start and to the end", () => {
    const list = tabs("a", "b", "c");
    expect(order(list, planTabMove(list, "t2", "t0"))).toEqual(["t2", "t0", "t1"]);
    expect(order(list, planTabMove(list, "t0", null))).toEqual(["t1", "t2", "t0"]);
  });

  it("renumbers when tabs share a position", () => {
    const list = tabs("V", "V", "V");
    const plan = planTabMove(list, "t2", "t1");
    expect(order(list, plan)).toEqual(["t0", "t2", "t1"]);
    expect(new Set(plan.values()).size).toBe(3);
  });

  it("does nothing when dropped on itself", () => {
    expect(planTabMove(tabs("a", "b"), "t0", "t0").size).toBe(0);
  });
});
