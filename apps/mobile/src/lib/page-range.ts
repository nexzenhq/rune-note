/**
 * Page indexes from what people type into a print dialog, such as `1-3, 7`. Null when any part of it
 * is not a page of the note.
 */
export const parsePageRange = (text: string, count: number): number[] | null => {
	const picked = new Set<number>();
	for (const part of text.split(",")) {
		const match = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/u.exec(part);
		if (!match) return null;
		const from = Number(match[1]);
		const to = Number(match[2] ?? from);
		if (from < 1 || to > count || from > to) return null;
		for (let page = from; page <= to; page++) picked.add(page - 1);
	}
	return [...picked].sort((a, b) => a - b);
};
