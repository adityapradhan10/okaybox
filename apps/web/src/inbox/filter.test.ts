import { describe, expect, it } from "vitest";

import {
  createFilterModel,
  filterChoices,
  isFiltered,
  matches,
  NO_FILTER,
  OTHERS,
  valueLabel,
  YOU,
} from "./filter.ts";
import { testItem } from "./testItem.ts";

const request = { ...testItem, author: "ana", reviewers: ["me", "acme/web"], assignees: ["bo"] };
const mine = { ...testItem, own: true, author: "me", reviewers: ["ana"], assignees: ["me"] };

describe("matches", () => {
  it.each([
    [{ author: YOU }, [false, true]],
    [{ author: OTHERS }, [true, false]],
    [{ author: "ana" }, [true, false]],
    [{ reviewer: YOU }, [true, false]],
    [{ reviewer: "acme/web" }, [true, false]],
    [{ reviewer: "ana" }, [false, true]],
    [{ assignee: "me" }, [false, true]],
    [{ assignee: "bo", author: "ana" }, [true, false]],
    [{}, [true, true]],
  ])("%o keeps %o", (change, expected) => {
    const filter = { ...NO_FILTER, ...change };
    expect([matches(request, filter), matches(mine, filter)]).toEqual(expected);
    expect(isFiltered(filter)).toBe(Object.keys(change).length > 0);
  });
});

describe("filterChoices", () => {
  it("lists other authors and reviewers, and every assignee, sorted once", () => {
    const zed = { ...request, author: "zed", reviewers: ["me"] };
    expect(filterChoices([zed, request, mine], "me")).toEqual({
      authors: ["ana", "zed"],
      reviewers: ["acme/web", "ana"],
      assignees: ["bo", "me"],
    });
  });
});

describe("valueLabel", () => {
  it("names the viewer you", () => {
    expect(valueLabel(YOU, "me")).toBe("you");
    expect(valueLabel("me", "me")).toBe("you");
    expect(valueLabel(OTHERS, "me")).toBe("others");
    expect(valueLabel("ana", null)).toBe("ana");
  });
});

describe("createFilterModel", () => {
  it("sets, toggles off and clears", () => {
    const model = createFilterModel();
    model.toggle("author", YOU);
    model.toggle("assignee", "bo");
    expect(model.store.get()).toEqual({ author: YOU, reviewer: null, assignee: "bo" });
    model.toggle("author", YOU);
    expect(model.store.get().author).toBeNull();
    model.clear();
    expect(model.store.get()).toEqual(NO_FILTER);
  });
});
