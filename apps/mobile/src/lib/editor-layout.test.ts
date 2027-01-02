import { expect, test } from "bun:test";

import { arrangeEditor } from "./editor-layout";

const insets = { top: 30, bottom: 24 };
const arrange = (
	width: number,
	choice: "docked" | "floating" | "focus",
	input: { controls?: number; strip?: number; more?: boolean; reading?: boolean } = {},
) =>
	arrangeEditor({
		width,
		insets,
		controls: 0,
		choice,
		strip: 0,
		more: false,
		reading: false,
		...input,
	});

test("a phone floats its bars at both ends of the screen", () => {
	const phone = arrange(412, "docked");
	expect(phone.layout).toBe("floating");
	expect(phone.barTop).toBe(30 + 12 + 48 + 8);
	expect(phone.barBottom).toBe(24 + 48 + 8);
	expect(phone.oneBar).toBe(false);
});

test("the bottom bar moves above the zoom window", () => {
	expect(arrange(412, "floating", { strip: 280 }).bottom).toBe(288);
});

test("floating bars line up with the window buttons of an iPad", () => {
	for (const width of [427, 1000]) {
		const { top, barTop } = arrange(width, "floating", { controls: 54 });
		expect(top + 48 / 2).toBe(54);
		expect(barTop).toBe(top + 48 + 8);
	}
});

test("a second bar counts as covered while it shows", () => {
	expect(arrange(412, "floating", { more: true }).barBottom).toBe(24 + 48 + 52 + 8);
	expect(arrange(854, "floating", { more: true }).barTop).toBe(30 + 16 + 48 + 52 + 8);
	expect(arrange(1280, "floating", { more: true }).barTop).toBe(30 + 16 + 48 + 52 + 8);
	expect(arrange(1280, "floating").barTop).toBe(30 + 16 + 48 + 8);
	expect(arrange(854, "floating", { more: true, reading: true }).barTop).toBe(102);
});

test("a tablet keeps the colours next to the tools only when there is room", () => {
	expect(arrange(854, "floating").oneBar).toBe(false);
	expect(arrange(1068, "floating").oneBar).toBe(true);
	expect(arrange(854, "docked").oneBar).toBe(true);
});

test("only floating bars cover the page", () => {
	expect(arrange(1280, "docked").barTop).toBe(0);
	expect(arrange(1280, "floating").barBottom).toBe(0);
	// The same as floating, so the page stays put when the bars go.
	for (const width of [800, 1280])
		expect(arrange(width, "focus", { more: true }).barTop).toBe(
			arrange(width, "floating", { more: true }).barTop,
		);
});
