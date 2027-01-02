import { expect, test } from "bun:test";

import { parsePageRange } from "./page-range";

test("reads pages and ranges in page order, once each", () => {
	expect(parsePageRange("7, 1-3,2", 9)).toEqual([0, 1, 2, 6]);
});

test("refuses pages the note does not have and anything else", () => {
	for (const text of ["", "0", "4-2", "8-10", "a", "1,,2"])
		expect(parsePageRange(text, 9)).toBeNull();
});
