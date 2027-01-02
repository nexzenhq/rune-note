import { useState } from "react";
import { type GestureResponderEvent, Pressable, ScrollView, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { ColorPicker } from "@/components/ui/ColorPicker";
import { type Anchor, Popover, useMeasure } from "@/components/ui/Popover";
import { toArgb } from "@/lib/color";
import { DEFAULT_PEN_COLORS } from "@/lib/design-tokens";
import type { SelectionAction, SelectionEvent } from "@/modules/riha-ink";

interface SelectionMenuProps {
	selection: Extract<SelectionEvent, { active: true }>;
	/** Canvas size in dp. */
	canvas: { width: number; height: number };
	/** Space at the top of the canvas that a toolbar covers. */
	barTop: number;
	onAction: (action: SelectionAction, color?: number) => void;
	onConvert: () => void;
	onShare: () => void;
	onSaveElement: () => void;
}

const HEIGHT = 44;

/** Floating actions next to a selection: above it if there is room, otherwise below. */
export const SelectionMenu = ({
	selection,
	canvas,
	barTop,
	onAction,
	onConvert,
	onShare,
	onSaveElement,
}: SelectionMenuProps) => {
	const [colorAnchor, setColorAnchor] = useState<Anchor | null>(null);
	const [color, setColor] = useState(DEFAULT_PEN_COLORS[0]!);
	const [width, setWidth] = useState(0);

	// The rotate handle sticks out above the box while resizing.
	const above = selection.y - HEIGHT - (selection.resizing ? 48 : 14);
	const below = selection.y + selection.height + 14;
	const top =
		above > barTop + 6
			? above
			: Math.min(Math.max(barTop + 6, below), canvas.height - HEIGHT - 10);
	const left = Math.min(
		Math.max(8, selection.x + selection.width / 2 - width / 2),
		Math.max(8, canvas.width - width - 8),
	);
	const measure = useMeasure();
	const actions: {
		label: string;
		onPress: (event: GestureResponderEvent) => void;
		hidden?: boolean;
	}[] = [
		{ label: "Cut", onPress: () => onAction("cut") },
		{ label: "Copy", onPress: () => onAction("copy") },
		{ label: "Duplicate", onPress: () => onAction("duplicate") },
		{ label: "Delete", onPress: () => onAction("delete") },
		{ label: "Resize", onPress: () => onAction("resize"), hidden: selection.resizing },
		{
			label: "Colour",
			onPress: (event) => measure(event, setColorAnchor),
			hidden: selection.count === 1 && selection.hasPicture,
		},
		{ label: "To text", onPress: onConvert, hidden: !selection.hasInk },
		{ label: "Share", onPress: onShare },
		{ label: "Save as element", onPress: onSaveElement },
		{ label: "To front", onPress: () => onAction("front") },
		{ label: "To back", onPress: () => onAction("back") },
	];
	return (
		<View
			onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
			style={{ top, left, maxWidth: canvas.width - 16, height: HEIGHT }}
			className={`absolute overflow-hidden rounded-full border border-border bg-bar shadow-xl ${width === 0 ? "opacity-0" : ""}`}
		>
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				{actions.map(
					({ label, onPress, hidden }) =>
						!hidden && (
							<Pressable
								key={label}
								accessibilityRole="button"
								onPress={onPress}
								className="h-11 justify-center border-r border-border px-3.5 active:opacity-60"
							>
								<AppText variant="callout" className="font-sans-medium">
									{label}
								</AppText>
							</Pressable>
						),
				)}
			</ScrollView>
			<Popover anchor={colorAnchor} onClose={() => setColorAnchor(null)} width={330}>
				<ColorPicker
					value={color}
					onChange={(next) => {
						setColor(next);
						onAction("recolor", toArgb(next));
					}}
				/>
			</Popover>
		</View>
	);
};
