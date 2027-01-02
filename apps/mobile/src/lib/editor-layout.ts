/**
 * How the editor arranges its toolbars. `docked` puts full-width bars above the page, `floating`
 * lays them over it, and `focus` leaves only the button that brings them back.
 */
export type EditorLayout = "docked" | "floating" | "focus";

/** Narrower than this, one bar goes to the bottom of the screen, where a thumb can reach. */
const PHONE_WIDTH = 700;
/** What the other two floating bars and the gaps take from the tools. */
const SIDE_BARS = 420;
/** Least room for the tools and a few colours to sit in one bar. */
const ONE_BAR = 600;
const BAR = 48;
/** The second bar, and the gap to the first one. */
const SECOND_BAR = BAR + 4;
/** Between a floating bar and a page that was moved clear of it. */
const CLEARANCE = 8;

interface EditorLayoutInput {
	/** Of the window. */
	width: number;
	insets: { top: number; bottom: number };
	/** On an iPad, how far down the middle of its window buttons is. Otherwise 0. */
	controls: number;
	choice: EditorLayout;
	/** Height of the magnified writing strip, or 0 while it is closed. */
	strip: number;
	/** Whether the user opened the second bar, with all colours and widths. */
	more: boolean;
	/** Read only has no tools. */
	reading: boolean;
}

/** Where everything goes, in dp. `barTop` and `barBottom` are what the bars cover of the page. */
export const arrangeEditor = ({
	width,
	insets,
	controls,
	choice,
	strip,
	more,
	reading,
}: EditorLayoutInput) => {
	const phone = width < PHONE_WIDTH;
	// Two full-width bars would take too much of a phone.
	const layout = phone && choice === "docked" ? "floating" : choice;
	const floating = layout === "floating";
	const margin = phone ? 12 : 16;
	const top = controls > 0 ? Math.max(0, controls - BAR / 2) : insets.top + margin;
	const bottom = strip > 0 ? strip + CLEARANCE : Math.max(insets.bottom, margin);
	const oneBar = layout === "docked" || (!phone && width - SIDE_BARS >= ONE_BAR);
	const second = !reading && more ? SECOND_BAR : 0;
	return {
		layout,
		phone,
		/** Distance of the floating bars from the edges of the screen. */
		top,
		bottom,
		barTop: layout === "docked" ? 0 : top + BAR + (phone ? 0 : second) + CLEARANCE,
		barBottom: floating && phone && !reading ? bottom + BAR + second + CLEARANCE : 0,
		/** Whether there is room for a few colours and widths next to the tools. */
		oneBar,
	};
};
