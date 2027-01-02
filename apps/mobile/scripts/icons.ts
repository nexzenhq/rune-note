/**
 * Writes `src/components/ui/icons.ts`: `bun run icons`, after changing the list below.
 *
 * The Solar package has a component of several SVG views for every icon, which is slow to open a note with. The app
 * draws the same shapes in one native view instead (`IconView` in `modules/riha-ink`), so this turns each icon into
 * a line of text. Shapes are separated by `|` and start with `f` for a fill, `e` for one with the even-odd rule or
 * `s` for a line, then `2` for the fainter part of a duotone icon, then an SVG path.
 */
import { plugin } from "bun";
import {
	type ComponentType,
	createContext,
	createElement,
	type PropsWithChildren,
	use,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** From the Solar set. Duotone unless a mark has to be a plain line or a solid shape. */
const ICONS = {
	Add: "linear/add",
	AltArrowDown: "outline/alt-arrow-down",
	AltArrowUp: "outline/alt-arrow-up",
	ArchiveUp: "bold-duotone/archive-up",
	ArrowLeft: "bold-duotone/arrow-left",
	ArrowRight: "bold-duotone/arrow-right",
	ArrowToDownLeft: "bold-duotone/arrow-to-down-left",
	Bolt: "bold-duotone/bolt",
	Bookmark: "bold/bookmark",
	Camera: "bold-duotone/camera",
	CheckCircle: "bold-duotone/check-circle",
	Check: "linear/check",
	CircleDashed: "linear/circle-dashed",
	ClipboardCopy: "bold-duotone/clipboard-copy",
	ClockCircle: "bold-duotone/clock-circle",
	Close: "linear/close",
	CloudDownload: "bold-duotone/cloud-download",
	CloudUpload: "bold-duotone/cloud-upload",
	Copy: "bold-duotone/copy",
	Docked: "bold-duotone/window-frame",
	Documents: "bold-duotone/documents",
	Download: "bold-duotone/download",
	Eraser: "bold-duotone/eraser",
	EyeScan: "bold-duotone/eye-scan",
	FaceScanSquare: "bold-duotone/face-scan-square",
	FilePlus: "bold-duotone/file-plus",
	FileSend: "bold-duotone/file-send",
	FileStack: "bold-duotone/file-stack",
	FileText: "bold-duotone/file-text",
	FlatBrush: "bold-duotone/flat-brush",
	Floating: "bold-duotone/sidebar-minimalistic",
	Focus: "bold-duotone/maximize-square-3",
	FolderPlus: "bold-duotone/folder-plus",
	FolderUp: "bold-duotone/folder-up",
	FolderWithFiles: "bold-duotone/folder-with-files",
	Gallery: "bold-duotone/gallery",
	GoTo: "bold-duotone/square-double-alt-arrow-right",
	Hand: "bold-duotone/hand",
	Heart: "bold/heart-angle",
	HeartOutline: "linear/heart-angle",
	Highlighter: "bold-duotone/highlighter",
	Home: "bold-duotone/home-2",
	InboxOut: "bold-duotone/inbox-out",
	ListUnordered: "bold-duotone/list-unordered",
	Logout: "bold-duotone/logout-2",
	Magnifier: "bold-duotone/minimalistic-magnifier",
	Microscope: "bold-duotone/microscope",
	Minus: "linear/minus",
	MoveToFolder: "bold-duotone/move-to-folder",
	Notebook: "bold-duotone/notebook",
	Pen: "bold-duotone/pen",
	PenLine: "bold-duotone/pen-2",
	Pipette: "bold-duotone/pipette",
	Redo: "bold-duotone/undo-right-round",
	Refresh: "bold-duotone/refresh",
	Routing: "bold-duotone/routing-3",
	RulerAngular: "bold-duotone/ruler-angular",
	Selection: "bold-duotone/selection",
	Settings: "bold-duotone/settings",
	SliderVertical: "bold-duotone/slider-vertical",
	Star: "bold/star",
	StarOutline: "linear/star",
	TextAlignCenter: "bold-duotone/text-align-center",
	TextAlignLeft: "bold-duotone/text-align-left",
	TextAlignRight: "bold-duotone/text-align-right",
	TextBold: "bold-duotone/text-bold",
	TextFormat: "bold-duotone/text-format",
	TextItalic: "bold-duotone/text-italic",
	Trash: "bold-duotone/trash-bin-trash",
	Tuning: "bold-duotone/tuning-2",
	Undo: "bold-duotone/undo-left-round",
	Upload: "bold-duotone/upload",
	Widget: "bold-duotone/widget",
};

/** Drawn for the app, as Solar has no lasso. */
const LASSO = [
	"M3.704 14.467C2.327 12.832 1.754 10.847 2.094 8.894C2.435 6.941 3.665 5.157 5.549 3.886C7.433 2.614 9.837 1.943 12.301 2.003C14.765 2.063 17.114 2.848 18.898 4.208C20.682 5.568 21.776 7.408 21.968 9.374C22.161 11.34 21.44 13.294 19.942 14.859C18.445 16.425 16.277 17.494 13.855 17.86C11.433 18.226 8.927 17.863 6.819 16.842",
	"M7 22C5.743 21.057 5.002 19.578 5 18.006",
	"M7 16C7 17.105 6.105 18 5 18C3.895 18 3 17.105 3 16C3 14.895 3.895 14 5 14C6.105 14 7 14.895 7 16Z",
];

/** The native side only knows these commands. */
const checked = (path: string) => {
	if (/[^MLHVCZ0-9. -]/.test(path)) throw new Error(`Unknown command in ${path}`);
	return path;
};

/** Four curves, which is within a thousandth of a circle. */
const circle = (x: number, y: number, r: number) => {
	const k = r * 0.5523;
	return `M${x + r} ${y}C${x + r} ${y + k} ${x + k} ${y + r} ${x} ${y + r}C${x - k} ${y + r} ${x - r} ${y + k} ${x - r} ${y}C${x - r} ${y - k} ${x - k} ${y - r} ${x} ${y - r}C${x + k} ${y - r} ${x + r} ${y - k} ${x + r} ${y}Z`;
};

interface ShapeProps {
	d?: string;
	cx?: string;
	cy?: string;
	r?: string;
	stroke?: string;
	fillRule?: string;
	opacity?: number;
}

/** What the icon that is being rendered has drawn so far. */
let drawn: string[] = [];
const Faint = createContext(false);

const useShape = ({ stroke, fillRule, opacity }: ShapeProps, path: string) => {
	const faint = use(Faint) || opacity === 0.5;
	const look = stroke ? "s" : fillRule === "evenodd" ? "e" : "f";
	drawn.push(`${look}${faint ? "2" : ""}${checked(path)}`);
	return null;
};

// Instead of drawing, these write down what they are given.
plugin({
	name: "listening-svg",
	setup: (build) => {
		build.module("react-native-svg", () => ({
			loader: "object",
			exports: {
				Svg: ({ children }: PropsWithChildren) => children,
				G: ({ opacity, children }: PropsWithChildren<ShapeProps>) =>
					createElement(Faint, { value: opacity === 0.5 }, children),
				Path: (props: ShapeProps) => useShape(props, props.d ?? ""),
				Circle: (props: ShapeProps) =>
					useShape(props, circle(Number(props.cx), Number(props.cy), Number(props.r))),
			},
		}));
	},
});

const lines: string[] = [];
for (const [name, path] of Object.entries(ICONS)) {
	const icons: Record<string, ComponentType> = await import(
		`@solar-icons/react-native/${path}`
	);
	const [icon] = Object.values(icons);
	if (!icon) throw new Error(`No icon in ${path}`);
	drawn = [];
	renderToStaticMarkup(createElement(icon));
	lines.push(`export const ${name}Icon: SolarIcon =\n\t"${drawn.join("|")}";`);
}

await Bun.write(
	new URL("../src/components/ui/icons.ts", import.meta.url),
	`/**
 * Every icon in the app, from the Solar set by 480 Design (CC BY 4.0, credited in the README), except for the lasso.
 * Written by \`scripts/icons.ts\`, do not edit.
 */
import type { SolarIcon } from "./styled";

${lines.join("\n")}
export const LassoIcon: SolarIcon =
	"${LASSO.map((path) => `s${checked(path)}`).join("|")}";
`,
);
