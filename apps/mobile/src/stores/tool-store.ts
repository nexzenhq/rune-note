import Storage from "expo-sqlite/kv-store";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { replaceAt } from "@/lib/arrays";
import { toArgb } from "@/lib/color";
import {
	DEFAULT_HIGHLIGHTER_COLORS,
	DEFAULT_PEN_COLORS,
	LASER_COLOR,
} from "@/lib/design-tokens";
import type { EraserMode, PenStyle, ToolSpec, ToolType } from "@/modules/riha-ink";

const PT_PER_MM = 72 / 25.4;
const HIGHLIGHTER_ALPHA = 0.45;

/** Editable presets: tap to use, tap again to change. */
export interface InkPresets {
	colors: string[];
	color: number;
	/** Millimetres on paper. */
	widths: number[];
	width: number;
}

export type InkTool = "pen" | "highlighter" | "shape";

interface ToolState {
	active: ToolType;
	/** Where the eraser returns to when "back to pen" is on. */
	previous: ToolType;
	pen: InkPresets & {
		style: PenStyle;
		stabilization: number;
		pressure: number;
		tip: number;
		holdForShape: boolean;
	};
	highlighter: InkPresets & { straight: boolean };
	shape: InkPresets & { fill: boolean; snap: boolean };
	eraser: {
		mode: EraserMode;
		sizes: number[];
		size: number;
		highlighterOnly: boolean;
		returnToPen: boolean;
	};
	lasso: { ink: boolean; pictures: boolean; text: boolean };
	text: {
		color: string;
		size: number;
		font: number;
		bold: boolean;
		italic: boolean;
		align: number;
		background: string | null;
	};
	laser: { trail: boolean };
}

/** Versions before 1 came with three pen colours. Adds the later ones after the user's own. */
const withNewColors = (saved: unknown): unknown => {
	const old = (saved ?? {}) as Partial<ToolState>;
	const extend = <T extends InkPresets>(presets: T | undefined) =>
		presets && {
			...presets,
			colors: [...new Set([...presets.colors, ...DEFAULT_PEN_COLORS.slice(3)])],
		};
	return { ...old, pen: extend(old.pen), shape: extend(old.shape) };
};

/** Lays saved settings over the defaults one section at a time, so options added later get theirs. */
const withSaved = (initial: ToolState, saved: unknown): ToolState => {
	const old = (saved ?? {}) as Partial<ToolState>;
	return {
		...initial,
		...old,
		pen: { ...initial.pen, ...old.pen },
		highlighter: { ...initial.highlighter, ...old.highlighter },
		shape: { ...initial.shape, ...old.shape },
		eraser: { ...initial.eraser, ...old.eraser },
		lasso: { ...initial.lasso, ...old.lasso },
		text: { ...initial.text, ...old.text },
		laser: { ...initial.laser, ...old.laser },
	};
};

export const useToolStore = create<ToolState>()(
	persist(
		(): ToolState => ({
			active: "pen",
			previous: "pen",
			pen: {
				style: "fountain",
				colors: DEFAULT_PEN_COLORS,
				color: 0,
				widths: [0.35, 0.55, 0.9],
				width: 1,
				stabilization: 0.3,
				pressure: 0.5,
				tip: 0.4,
				holdForShape: true,
			},
			highlighter: {
				colors: DEFAULT_HIGHLIGHTER_COLORS,
				color: 0,
				widths: [3, 5, 8],
				width: 1,
				straight: false,
			},
			shape: {
				colors: DEFAULT_PEN_COLORS,
				color: 0,
				widths: [0.35, 0.55, 0.9],
				width: 1,
				fill: false,
				snap: true,
			},
			eraser: {
				mode: "standard",
				sizes: [12, 24, 44],
				size: 1,
				highlighterOnly: false,
				returnToPen: false,
			},
			lasso: { ink: true, pictures: true, text: true },
			text: {
				color: DEFAULT_PEN_COLORS[0]!,
				size: 16,
				font: 0,
				bold: false,
				italic: false,
				align: 0,
				background: null,
			},
			laser: { trail: true },
		}),
		{
			name: "tools",
			storage: createJSONStorage(() => Storage),
			version: 1,
			migrate: withNewColors,
			merge: (saved, initial) => withSaved(initial, saved),
		},
	),
);

type Section = Exclude<keyof ToolState, "active" | "previous">;

export const updateTool = <K extends Section>(
	section: K,
	change: Partial<ToolState[K]>,
) => useToolStore.setState((state) => ({ [section]: { ...state[section], ...change } }));

export const selectTool = (active: ToolType) =>
	useToolStore.setState((state) =>
		state.active === active ? state : { active, previous: state.active },
	);

/** Replaces the colour or width in the currently selected preset slot. */
export const editPreset = (tool: InkTool, change: { color?: string; width?: number }) => {
	const presets = useToolStore.getState()[tool];
	updateTool(tool, {
		...(change.color && {
			colors: replaceAt(presets.colors, presets.color, change.color),
		}),
		...(change.width && {
			widths: replaceAt(presets.widths, presets.width, change.width),
		}),
	});
};

/** Selects a colour, as a new preset unless there is one already. */
export const addColor = (tool: InkTool, color: string) => {
	const { colors } = useToolStore.getState()[tool];
	const existing = colors.indexOf(color);
	updateTool(
		tool,
		existing >= 0
			? { color: existing }
			: { colors: [...colors, color], color: colors.length },
	);
};

export const isInkTool = (tool: ToolType): tool is InkTool =>
	tool === "pen" || tool === "highlighter" || tool === "shape";

const inkSpec = ({ colors, color, widths, width }: InkPresets, alpha = 1) => ({
	color: toArgb(colors[color] ?? colors[0]!, alpha),
	width: (widths[width] ?? widths[0]!) * PT_PER_MM,
});

/** What the native canvas needs to know about the active tool. */
export const toolSpec = (state: ToolState): ToolSpec => {
	const { active, pen, highlighter, shape, eraser, lasso, text, laser } = state;
	switch (active) {
		case "pen":
			return {
				type: "pen",
				pen: pen.style,
				...inkSpec(pen),
				stabilization: pen.stabilization,
				pressure: pen.pressure,
				tip: pen.tip,
				holdForShape: pen.holdForShape,
				snapEnds: shape.snap,
			};
		case "highlighter":
			return {
				type: "highlighter",
				...inkSpec(highlighter, HIGHLIGHTER_ALPHA),
				straight: highlighter.straight,
				stabilization: pen.stabilization,
				holdForShape: pen.holdForShape,
			};
		case "shape":
			return {
				type: "shape",
				...inkSpec(shape),
				fillShapes: shape.fill,
				snapEnds: shape.snap,
			};
		case "eraser":
			return {
				type: "eraser",
				eraser: eraser.mode,
				eraserSize: eraser.sizes[eraser.size] ?? 24,
				highlighterOnly: eraser.highlighterOnly,
			};
		case "lasso":
			return {
				type: "lasso",
				lassoInk: lasso.ink,
				lassoPictures: lasso.pictures,
				lassoText: lasso.text,
				color: toArgb(text.color),
				fontSize: text.size,
			};
		case "text":
			return {
				type: "text",
				color: toArgb(text.color),
				fontSize: text.size,
				font: text.font,
				bold: text.bold,
				italic: text.italic,
				align: text.align,
				textBackground: text.background ? toArgb(text.background) : 0,
			};
		case "laser":
			return { type: "laser", laserTrail: laser.trail, color: toArgb(LASER_COLOR) };
		case "picture":
		case "hand":
			return { type: active };
	}
};
