import type { ReactNode } from "react";
import { type LayoutChangeEvent, Platform, View } from "react-native";
import { Path, Svg } from "react-native-svg";
import { withUniwind } from "uniwind";

import { cn } from "@/lib/cn";
import { BackdropBlur } from "@/modules/riha-ink";

/** From what an arrow points at to the panel. The arrow fills it. */
export const PANEL_GAP = 7;
/** How close to the side of a panel its arrow can be. */
const BEAK_INSET = 18;

/** Room above and below the panel for the arrow. */
const BEAK_ROOM = 10;
/** The line is drawn on the inside of the panel's round corners of 20. */
const CORNER = 19.5;
/** The arrow is a triangle with equal sides. This rounds its tip, and its sides into the panel. */
const ROUND = 4;
/** Where the tip would be without the rounding, above the panel. */
const APEX = -PANEL_GAP - ROUND;
const SIN = 0.5;
const COS = Math.sqrt(3) / 2;
/** Half the arrow's width where it meets a straight edge. */
const FOOT = ((ROUND - APEX) * SIN) / COS;

/**
 * The right half of the arrow, from its middle: where its side ends, and where it lands on a panel
 * that goes on for `reach`. Close to a round corner it lands on that.
 */
const landing = (reach: number) => {
	const corner = reach - CORNER;
	if (corner >= FOOT)
		return { side: [FOOT - ROUND * COS, -2], foot: [FOOT, 0], flat: FOOT };
	// The circle between both has its centre `ROUND` from the arrow's side and from the corner.
	const dx = ROUND * COS - corner;
	const dy = APEX - ROUND * SIN - CORNER;
	const along = dx * SIN + dy * COS;
	const t = -along - Math.sqrt(along ** 2 - dx ** 2 - dy ** 2 + (CORNER + ROUND) ** 2);
	const x = ROUND * COS + t * SIN;
	const y = APEX - ROUND * SIN + t * COS;
	const share = CORNER / (CORNER + ROUND);
	return {
		side: [x - ROUND * COS, y + ROUND * SIN],
		foot: [corner + (x - corner) * share, CORNER + (y - CORNER) * share],
	};
};

interface ShapeProps {
	width: number;
	height: number;
	/** Middle of the arrow, from the left of the panel. */
	beak: number;
	/** Whether the arrow is on the top edge, or else on the bottom one. */
	up: boolean;
	color?: string;
	borderColor?: string;
}

/** Panel and arrow as one shape, as a see-through panel would show where two overlap. */
const Shape = ({ width, height, beak, up, color, borderColor }: ShapeProps) => {
	const top = BEAK_ROOM + 0.5;
	const bottom = BEAK_ROOM + height - 0.5;
	const right = width - 0.5;
	const corner = `A${CORNER} ${CORNER} 0 0 1`;
	const arrow = () => {
		const before = landing(beak - 0.5);
		const after = landing(right - beak);
		const at = ([x = 0, y = 0]: number[], side = 1) => `${beak + x * side} ${top + y}`;
		const tip = [ROUND * COS, APEX + ROUND * 1.5];
		const into = `A${ROUND} ${ROUND} 0 0 0`;
		return [
			before.flat && `${corner} ${0.5 + CORNER} ${top}`,
			before.flat ? `L${at(before.foot, -1)}` : `${corner} ${at(before.foot, -1)}`,
			`${into} ${at(before.side, -1)}`,
			`L${at(tip, -1)}`,
			`A${ROUND} ${ROUND} 0 0 1 ${at(tip)}`,
			`L${at(after.side)}`,
			`${into} ${at(after.foot)}`,
			after.flat && `H${right - CORNER}`,
		];
	};
	return (
		<Svg width={width} height={height + BEAK_ROOM * 2}>
			<Path
				d={[
					`M0.5 ${top + CORNER}`,
					...arrow(),
					`${corner} ${right} ${top + CORNER}`,
					`V${bottom - CORNER}`,
					`${corner} ${right - CORNER} ${bottom}`,
					`H${0.5 + CORNER}`,
					`${corner} 0.5 ${bottom - CORNER}`,
					"Z",
				]
					.filter(Boolean)
					.join(" ")}
				transform={up ? undefined : `matrix(1 0 0 -1 0 ${height + BEAK_ROOM * 2})`}
				fill={color}
				stroke={borderColor}
				strokeWidth={1}
			/>
		</Svg>
	);
};

const StyledShape = withUniwind(Shape);

interface PanelProps {
	left: number;
	top: number;
	width: number;
	/** As laid out. Hidden while this is 0. */
	height: number;
	maxHeight: number;
	/** What the arrow points at, from the left of the window. */
	target: number;
	up?: boolean;
	/** For a panel that stays open while the page behind it moves. */
	live?: boolean;
	onLayout?: (event: LayoutChangeEvent) => void;
	children: ReactNode;
}

/** What every dropdown looks like: the page softly behind it, and an arrow to what opened it. */
export const Panel = ({
	left,
	top,
	width,
	height,
	maxHeight,
	target,
	up = true,
	live = false,
	onLayout,
	children,
}: PanelProps) => (
	<View
		onLayout={onLayout}
		style={{ left, top, width, maxHeight }}
		className={cn("absolute rounded-[20px] shadow-2xl", height === 0 && "opacity-0")}
	>
		<View className="absolute inset-0 overflow-hidden rounded-[20px]">
			{live && Platform.OS === "android" ? (
				// The blur does not follow the page there, and sharp ink behind text is hard to read.
				<View className="flex-1 bg-bar" />
			) : (
				<BackdropBlur style={{ flex: 1 }} />
			)}
		</View>
		{height > 0 && (
			<View pointerEvents="none" className="absolute left-0" style={{ top: -BEAK_ROOM }}>
				<StyledShape
					width={width}
					height={height}
					beak={Math.min(Math.max(target - left, BEAK_INSET), width - BEAK_INSET)}
					up={up}
					colorClassName="accent-menu"
					borderColorClassName="accent-border"
				/>
			</View>
		)}
		<View className="m-px shrink overflow-hidden rounded-[19px]">{children}</View>
	</View>
);
