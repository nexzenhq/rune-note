import { useState } from "react";
import { type GestureResponderEvent, Pressable, ScrollView, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { ColorPicker } from "@/components/ui/ColorPicker";
import {
	AddIcon,
	CircleDashedIcon,
	MinusIcon,
	PipetteIcon,
	TextAlignCenterIcon,
	TextAlignLeftIcon,
	TextAlignRightIcon,
	TextBoldIcon,
	TextItalicIcon,
	TrashIcon,
} from "@/components/ui/icons";
import { MenuDivider, MenuItem } from "@/components/ui/MenuItem";
import { type Anchor, Popover, useMeasure } from "@/components/ui/Popover";
import { Slider } from "@/components/ui/Slider";
import { splice } from "@/lib/arrays";
import { PALETTE } from "@/lib/design-tokens";
import {
	addColor,
	editPreset,
	type InkTool,
	updateTool,
	useToolStore,
} from "@/stores/tool-store";

import { BarButton, BarScroll } from "./Bar";
import { BarSplit } from "./BarSplit";
import { ColorWheel } from "./ColorWheel";
import { ToolStrip } from "./ToolStrip";
import { FontPanel, FONTS, TextBackgroundPanel } from "./ToolSettings";

/** Widest line each tool offers, in mm. */
const MAX_WIDTH: Record<InkTool, number> = { pen: 2.5, shape: 2.5, highlighter: 14 };

const millimetres = (value: number) => `${value.toFixed(value < 3 ? 2 : 1)} mm`;

/** Picks the first unused palette shade so a newly added preset stands out right away. */
const nextDefaultColor = (tool: InkTool, existing: readonly string[]) => {
	const used = new Set(existing.map((hex) => hex.toLowerCase()));
	const shades =
		tool === "highlighter"
			? PALETTE.flatMap((column) => [column[3], column[2], column[4]])
			: PALETTE.flatMap((column) => [column[1], column[2], column[0]]);
	return shades.find((hex) => !used.has(hex)) ?? existing[0] ?? PALETTE[0][0];
};

const removeColorPreset = (tool: InkTool, index: number) => {
	const { colors, color } = useToolStore.getState()[tool];
	if (colors.length <= 1) return;
	const next = splice(colors, index, 1);
	updateTool(tool, { colors: next, color: Math.min(color, next.length - 1) });
};

/** How many colours fit next to the tools. */
const FEW_COLORS = 3;

interface ToolOptionsProps {
	/** Only the first colours, and the selected one in place of the last of them if it is not there. */
	few?: boolean;
	/** Adds the eyedropper, and lets every section scroll on its own. */
	eyedropper?: { active: boolean; onPress: () => void };
}

/** Thickness and colour presets. Tapping the selected one edits it. */
const InkPresetRow = ({
	tool,
	few,
	eyedropper,
}: ToolOptionsProps & { tool: InkTool }) => {
	const presets = useToolStore((state) => state[tool]);
	const [editing, setEditing] = useState<{
		kind: "color" | "width" | "addColor";
		anchor: Anchor;
	} | null>(null);
	const [draftColor, setDraftColor] = useState(
		() => presets.colors[presets.color] ?? presets.colors[0]!,
	);
	const measure = useMeasure();
	const edit = (kind: "color" | "width", event: GestureResponderEvent) =>
		measure(event, (anchor) => setEditing({ kind, anchor }), 32);
	const openAdd = (event: GestureResponderEvent) => {
		setDraftColor(nextDefaultColor(tool, presets.colors));
		measure(event, (anchor) => setEditing({ kind: "addColor", anchor }), 32);
	};

	const wheel = (
		<BarButton label="Edit colour" onPress={(event) => edit("color", event)}>
			<ColorWheel />
		</BarButton>
	);
	const widths = presets.widths.map((width, index) => {
		const selected = index === presets.width;
		return (
			<BarButton
				key={index}
				label={`Thickness ${millimetres(width)}`}
				hint={selected ? "Opens the thickness slider" : undefined}
				selected={selected}
				onPress={(event) =>
					selected ? edit("width", event) : updateTool(tool, { width: index })
				}
			>
				<View
					className="w-[22px] rounded-full bg-foreground"
					style={{ height: 1 + (width / MAX_WIDTH[tool]) * 9 }}
				/>
			</BarButton>
		);
	});
	const pressColor = (index: number, event: GestureResponderEvent) =>
		index === presets.color ? edit("color", event) : updateTool(tool, { color: index });
	const colors = presets.colors.map((color, index) => ({
		id: String(index),
		label: `Colour ${index + 1}, ${color}`,
		hint: index === presets.color ? "Opens the colour picker" : undefined,
		content: (
			<View
				className="size-5 rounded-full border border-muted/30"
				style={{ backgroundColor: color }}
			/>
		),
	}));
	const lastShown = few ? Math.max(FEW_COLORS - 1, presets.color) : Infinity;

	return (
		<View className="h-full min-w-0 shrink flex-row items-center">
			{eyedropper ? (
				<BarSplit
					start={{
						id: "widths",
						content: <BarScroll>{widths}</BarScroll>,
					}}
					end={{
						id: "picker",
						className: "shrink-0",
						content: (
							<BarScroll>
								<BarButton
									icon={PipetteIcon}
									label="Pick a colour from the page"
									selected={eyedropper.active}
									onPress={eyedropper.onPress}
								/>
								{wheel}
							</BarScroll>
						),
					}}
				>
					<ToolStrip
						tools={[
							...colors,
							{ id: "add", label: "Add colour", icon: CircleDashedIcon },
						]}
						active={String(presets.color)}
						onPress={(id, event) =>
							id === "add" ? openAdd(event) : pressColor(Number(id), event)
						}
					/>
				</BarSplit>
			) : (
				<>
					{widths}
					{wheel}
					{colors.map(({ id, content, ...color }, index) =>
						few && index >= FEW_COLORS - 1 && index !== lastShown ? null : (
							<BarButton
								key={id}
								{...color}
								selected={index === presets.color}
								onPress={(event) => pressColor(index, event)}
							>
								{content}
							</BarButton>
						),
					)}
					<BarButton icon={CircleDashedIcon} label="Add colour" onPress={openAdd} />
				</>
			)}
			<Popover
				anchor={editing?.anchor ?? null}
				onClose={() => setEditing(null)}
				width={330}
			>
				{editing?.kind === "color" && (
					<ScrollView className="max-h-112">
						<ColorPicker
							key={presets.color}
							value={presets.colors[presets.color] ?? presets.colors[0]!}
							onChange={(color) => editPreset(tool, { color })}
						/>
						{presets.colors.length > 1 && (
							<>
								<MenuDivider />
								<MenuItem
									icon={TrashIcon}
									danger
									label="Remove colour"
									onPress={() => {
										removeColorPreset(tool, presets.color);
										setEditing(null);
									}}
								/>
							</>
						)}
					</ScrollView>
				)}
				{editing?.kind === "addColor" && (
					<ScrollView className="max-h-112">
						<ColorPicker value={draftColor} onChange={setDraftColor} />
						<MenuDivider />
						<View className="flex-row justify-end gap-2 px-4 py-2">
							<Button label="Cancel" onPress={() => setEditing(null)} />
							<Button
								label="Add"
								tone="primary"
								onPress={() => {
									addColor(tool, draftColor);
									setEditing(null);
								}}
							/>
						</View>
					</ScrollView>
				)}
				{editing?.kind === "width" && (
					<View className="py-2">
						<Slider
							label="Thickness"
							min={tool === "highlighter" ? 1 : 0.1}
							max={MAX_WIDTH[tool]}
							value={presets.widths[presets.width] ?? 0.5}
							format={millimetres}
							onChange={(width) => editPreset(tool, { width })}
						/>
					</View>
				)}
			</Popover>
		</View>
	);
};

const EraserOptions = () => {
	const { sizes, size } = useToolStore((state) => state.eraser);
	return (
		<View className="h-full flex-row items-center">
			{sizes.map((diameter, index) => (
				<BarButton
					key={diameter}
					label={`Eraser size ${index + 1}`}
					selected={index === size}
					onPress={() => updateTool("eraser", { size: index })}
				>
					<View
						className="rounded-full border-2 border-foreground"
						style={{ width: 9 + index * 6, height: 9 + index * 6 }}
					/>
				</BarButton>
			))}
		</View>
	);
};

const ALIGNMENTS = [
	{ icon: TextAlignLeftIcon, label: "Align left" },
	{ icon: TextAlignCenterIcon, label: "Align centre" },
	{ icon: TextAlignRightIcon, label: "Align right" },
];

type TextPanel = "font" | "color" | "background";

/** Font, size, alignment, colour and background, in GoodNotes 5 order. */
const TextOptions = () => {
	const text = useToolStore((state) => state.text);
	const [panel, setPanel] = useState<{ kind: TextPanel; anchor: Anchor } | null>(null);
	const measure = useMeasure();
	const open = (kind: TextPanel) => (event: GestureResponderEvent) =>
		measure(event, (anchor) => setPanel({ kind, anchor }), 32);
	const resize = (step: number) =>
		updateTool("text", { size: Math.min(96, Math.max(6, text.size + step)) });
	const alignment = ALIGNMENTS[text.align] ?? ALIGNMENTS[0]!;
	return (
		<View className="h-full flex-row items-center">
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Font, ${FONTS[text.font]}`}
				onPress={open("font")}
				className="h-full justify-center px-1 active:opacity-60"
			>
				<View className="h-8 min-w-20 items-center justify-center rounded-lg bg-raised px-3">
					<AppText variant="callout" className="font-sans-medium">
						{FONTS[text.font]}
					</AppText>
				</View>
			</Pressable>
			<BarButton icon={MinusIcon} label="Smaller text" onPress={() => resize(-1)} />
			<AppText variant="callout" className="min-w-5 text-center font-sans-medium">
				{Math.round(text.size)}
			</AppText>
			<BarButton icon={AddIcon} label="Larger text" onPress={() => resize(1)} />
			<BarButton
				icon={alignment.icon}
				label={alignment.label}
				onPress={() =>
					updateTool("text", { align: (text.align + 1) % ALIGNMENTS.length })
				}
			/>
			<BarButton label="Text colour" onPress={open("color")}>
				<View
					className="size-5 rounded-full border border-muted/30"
					style={{ backgroundColor: text.color }}
				/>
			</BarButton>
			<BarButton label="Text background" onPress={open("background")}>
				<View
					className="size-5 rounded-md border-2 border-muted/50"
					style={text.background ? { backgroundColor: text.background } : undefined}
				/>
			</BarButton>
			<BarButton
				icon={TextBoldIcon}
				label="Bold"
				selected={text.bold}
				onPress={() => updateTool("text", { bold: !text.bold })}
			/>
			<BarButton
				icon={TextItalicIcon}
				label="Italic"
				selected={text.italic}
				onPress={() => updateTool("text", { italic: !text.italic })}
			/>
			<Popover anchor={panel?.anchor ?? null} onClose={() => setPanel(null)} width={330}>
				{panel?.kind === "font" && <FontPanel />}
				{panel?.kind === "background" && <TextBackgroundPanel />}
				{panel?.kind === "color" && (
					<ColorPicker
						value={text.color}
						onChange={(color) => updateTool("text", { color })}
					/>
				)}
			</Popover>
		</View>
	);
};

const HINTS = {
	lasso: "Circle anything to move, copy or restyle it",
	picture: "Tap a picture to move or resize it",
	laser: "Points without leaving a mark",
	hand: "",
} as const;

/** Presets of the active tool, for a toolbar. */
export const ToolOptions = (props: ToolOptionsProps) => {
	const active = useToolStore((state) => state.active);
	switch (active) {
		case "pen":
		case "highlighter":
		case "shape":
			return <InkPresetRow key={active} tool={active} {...props} />;
		case "eraser":
			return <EraserOptions />;
		case "text":
			return <TextOptions />;
		default:
			return (
				<AppText variant="callout" tone="muted" numberOfLines={1} className="px-2">
					{HINTS[active]}
				</AppText>
			);
	}
};
