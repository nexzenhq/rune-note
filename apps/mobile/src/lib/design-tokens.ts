/**
 * Colors needed as plain strings in JS: the native canvas, navigation theme and ink itself.
 * Keep `THEME_COLORS` in sync with src/global.css.
 */
export const THEME_COLORS = {
	light: { screen: "#f7f0e5", bar: "#fcf6ec", accent: "#85503e" },
	dark: { screen: "#141414", bar: "#141414", accent: "#c98d76" },
} as const;

/** Starting pen presets, then the wider palette in the colour picker. */
/** The first three show in the floating toolbar, the rest in the bar below it. */
export const DEFAULT_PEN_COLORS = [
	"#23222f",
	"#d0433c",
	"#2f5fb3",
	"#2f8a63",
	"#f2a33c",
	"#d97a1e",
	"#7a4fa3",
];
export const DEFAULT_HIGHLIGHTER_COLORS = ["#ffd84d", "#8fe388", "#ff9ec4"];
export const LASER_COLOR = "#e5322d";

export const PALETTE = [
	["#23222f", "#55536a", "#8b889b", "#bdbac7", "#e4e1e8", "#ffffff"],
	["#7d1f2b", "#d0433c", "#ee6c5d", "#f59a86", "#f9c4b6", "#fde6df"],
	["#8a4b12", "#d97a1e", "#f2a33c", "#ffc56b", "#ffe0a8", "#fff3d9"],
	["#1f5a43", "#2f8a63", "#59b588", "#8fd6b0", "#c2ebd5", "#e6f7ee"],
	["#1d3f7c", "#2f5fb3", "#4d8fe0", "#83b9f2", "#b9d8f8", "#e3effc"],
	["#4b2c70", "#7a4fa3", "#a57bcd", "#c9a8e6", "#e1cdf3", "#f3eafb"],
] as const;

export const PAPER_COLORS = {
	white: "#ffffff",
	cream: "#fbf4e2",
	dark: "#26252d",
} as const;

export const COVER_COLORS = [
	"#d9573f",
	"#2b2a3d",
	"#3d7a78",
	"#e0a13a",
	"#6d8c5a",
	"#4c6fae",
	"#a45a7c",
	"#b9a48c",
] as const;

export const FOLDER_COLORS = [
	"#e39a5c",
	"#d9573f",
	"#3d7a78",
	"#4c6fae",
	"#a45a7c",
	"#6d8c5a",
] as const;

export const TEXT_BACKGROUNDS = ["#fff3c4", "#ffdcd5", "#d6f0e1", "#d9e8f8"] as const;
