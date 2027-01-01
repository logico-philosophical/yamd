import { describe, expect, it } from "vitest";
import { assertNever, matchObject, matchString } from "./index.ts";

type Color = "red" | "green" | "blue";

type Shape =
  | { type: "circle"; radius: number }
  | { type: "rect"; width: number; height: number };

describe("matchString", () => {
  it("dispatches exhaustively and narrows each arm", () => {
    const label = (c: Color): string =>
      matchString(c, {
        red: (v) => `R:${v}`,
        green: (v) => `G:${v}`,
        blue: (v) => `B:${v}`,
      });

    expect(label("red")).toBe("R:red");
    expect(label("green")).toBe("G:green");
    expect(label("blue")).toBe("B:blue");
  });

  it("enforces exhaustiveness, no excess arms, and rejects wide string at compile time", () => {
    const color = "red" as Color;
    const wide: string = "red";

    expect(() => {
      // @ts-expect-error -- missing "blue" arm
      matchString(color, { red: () => 1, green: () => 2 });
    }).not.toThrow();

    expect(() => {
      const extra = { red: () => 1, green: () => 2, blue: () => 3, yellow: () => 4 };
      // @ts-expect-error -- excess "yellow" arm
      matchString(color, extra);
    }).not.toThrow();

    expect(() => {
      // @ts-expect-error -- wide string is not a finite union
      matchString(wide, {});
    }).toThrow();
  });
});

describe("matchObject", () => {
  it("dispatches exhaustively on the type discriminant and narrows each arm", () => {
    const area = (s: Shape): number =>
      matchObject(s, {
        circle: (c) => Math.PI * c.radius * c.radius,
        rect: (r) => r.width * r.height,
      });

    expect(area({ type: "circle", radius: 2 })).toBeCloseTo(Math.PI * 4);
    expect(area({ type: "rect", width: 3, height: 4 })).toBe(12);
  });

  it("enforces exhaustiveness, no excess arms, and rejects wide discriminant at compile time", () => {
    const shape = { type: "circle", radius: 1 } as Shape;
    const wide: { type: string } = { type: "circle" };

    expect(() => {
      // @ts-expect-error -- missing "rect" arm
      matchObject(shape, { circle: () => 1 });
    }).not.toThrow();

    expect(() => {
      const extra = { circle: () => 1, rect: () => 2, triangle: () => 3 };
      // @ts-expect-error -- excess "triangle" arm
      matchObject(shape, extra);
    }).not.toThrow();

    expect(() => {
      // @ts-expect-error -- wide string discriminant rejected
      matchObject(wide, {});
    }).toThrow();
  });
});

describe("assertNever", () => {
  it("throws if reached at runtime and rejects non-never at compile time", () => {
    const bogus = "oops" as unknown as never;
    expect(() => assertNever(bogus)).toThrow('Unexpected value: "oops"');

    // @ts-expect-error -- string is not assignable to never
    const badCheck = () => assertNever("not never");
    expect(typeof badCheck).toBe("function");
  });
});
