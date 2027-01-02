import { type ReactNode, useRef, useState } from "react";
import { type GestureResponderEvent, type LayoutChangeEvent, View } from "react-native";

import { cn } from "@/lib/cn";
import {
	type BarSection,
	updateSettings,
	useSettingsStore,
} from "@/stores/settings-store";

import { ContentWidth } from "./Bar";

/** Of a section that always stays: one button and the padding of a `BarScroll`. */
const LEAST = 56;

interface Side {
	/** Its width is remembered under this name. */
	id: BarSection;
	/** Has to scroll when it does not fit, so usually a `BarScroll` or a `ToolStrip`. */
	content: ReactNode;
	/** How it takes part in the row until the user gives it a width. */
	className?: string;
	/** May be wider than what is in it. */
	fills?: boolean;
}

/**
 * Sections of a bar with lines between them. When they do not all fit, dragging a line decides
 * which side shows more.
 */
export const BarSplit = ({
	start,
	end,
	children,
}: {
	start: Side;
	end?: Side;
	/** The middle, which takes what the sides leave. */
	children: ReactNode;
}) => {
	const saved = useSettingsStore((state) => state.barRoom);
	const [drag, setDrag] = useState<{ id: BarSection; room: number } | null>(null);
	const [bar, setBar] = useState(Infinity);
	/** Width of everything in a side. */
	const [full, setFull] = useState<Partial<Record<BarSection, number>>>({});
	const shown = useRef<Partial<Record<BarSection, number>>>({});
	const from = useRef({ x: 0, room: 0 });

	/** The width the user gave a side, as far as there is use and room for it. */
	const roomOf = (side: Side, other: number) => {
		const wanted = drag?.id === side.id ? drag.room : saved[side.id];
		if (wanted === undefined) return undefined;
		const useful = side.fills ? Infinity : (full[side.id] ?? wanted);
		return Math.max(LEAST, Math.min(wanted, useful, bar - other - LEAST));
	};
	const startRoom = roomOf(start, end ? LEAST : 0);
	const endRoom = end && roomOf(end, startRoom ?? full[start.id] ?? LEAST);

	const section = (side: Side, room: number | undefined) => (
		<ContentWidth
			value={(width) =>
				setFull((old) => (old[side.id] === width ? old : { ...old, [side.id]: width }))
			}
		>
			<View
				className={cn("h-full flex-row", side.className)}
				// Gives way before the middle does, but only down to the width the user chose.
				style={room === undefined ? undefined : { minWidth: room, flexShrink: 1000 }}
				onLayout={({ nativeEvent }: LayoutChangeEvent) => {
					shown.current[side.id] = nativeEvent.layout.width;
				}}
			>
				{side.content}
			</View>
		</ContentWidth>
	);

	/** `direction` is 1 when moving the line to the right gives the side more room. */
	const line = (side: Side, other: Side | undefined, direction: 1 | -1) => {
		const dragged = drag?.id === side.id;
		const stop = () => {
			if (drag) updateSettings({ barRoom: { ...saved, [drag.id]: drag.room } });
			setDrag(null);
		};
		return (
			// Wider than the line, so a finger can find it, and above the sections on both sides.
			<View
				className="z-10 -mx-[9.5px] h-full w-5 shrink-0 items-center justify-center"
				onStartShouldSetResponder={() => true}
				onResponderTerminationRequest={() => false}
				onResponderGrant={({ nativeEvent }: GestureResponderEvent) => {
					from.current = { x: nativeEvent.pageX, room: shown.current[side.id] ?? LEAST };
					setDrag({ id: side.id, room: from.current.room });
				}}
				onResponderMove={({ nativeEvent }: GestureResponderEvent) => {
					const room =
						from.current.room + (nativeEvent.pageX - from.current.x) * direction;
					const most = Math.min(
						side.fills ? Infinity : (full[side.id] ?? Infinity),
						bar - LEAST - ((other && shown.current[other.id]) ?? 0),
					);
					setDrag({ id: side.id, room: Math.max(LEAST, Math.min(room, most)) });
				}}
				onResponderRelease={stop}
				onResponderTerminate={stop}
			>
				<View
					className={cn(
						"h-6 rounded-full",
						dragged ? "w-[3px] bg-accent" : "w-px bg-foreground/50",
					)}
				/>
			</View>
		);
	};

	return (
		<View
			className={cn("h-full min-w-0 shrink flex-row items-center", end?.fills && "grow")}
			onLayout={({ nativeEvent }) => setBar(nativeEvent.layout.width)}
		>
			{section({ className: "shrink-0", ...start }, startRoom)}
			{line(start, end, 1)}
			<View className="h-full shrink flex-row" style={{ minWidth: LEAST }}>
				{children}
			</View>
			{end && line(end, start, -1)}
			{end && section({ className: "min-w-0 shrink", ...end }, endRoom)}
		</View>
	);
};
