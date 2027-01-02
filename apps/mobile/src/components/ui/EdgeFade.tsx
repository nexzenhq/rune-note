import type { ReactNode } from "react";
import { useColorScheme, View } from "react-native";
import { withUniwind } from "uniwind";

import { cn } from "@/lib/cn";
import { THEME_COLORS } from "@/lib/design-tokens";
import { isIpad } from "@/lib/ipad";
import { BackdropBlur, EdgeBlur } from "@/modules/riha-ink";

const StyledEdgeBlur = withUniwind(EdgeBlur);

/** Starts and ends slowly, as an even fade shows an edge at both ends. The native blurs follow the same curve. */
const EASE = Array.from({ length: 11 }, (_, step) => {
	const at = step / 10;
	return 1 - at * at * (3 - 2 * at);
});

/**
 * An iPad can only blur evenly, so stronger blurs lie over fainter ones that reach further down. `share`
 * is how much of the full blur each one has. `from` and `to` are where each one fades out, as parts of the whole fade.
 */
const LAYERS = [
	{ share: 0.26, from: 0.65, to: 1 },
	{ share: 0.52, from: 0.35, to: 0.85 },
	{ share: 1, from: 0, to: 0.65 },
];

/** How much of an edge is blurred and tinted, and how much of that fades out towards the middle. */
interface Edge {
	/** 0 for none. */
	height: number;
	fade: number;
	/** How much the tint covers before the fade, from 0 to 1. */
	opacity: number;
}

interface Look {
	/** How far out of focus it is before the fade. */
	blur: number;
	tint: "screen" | "bar";
}

const NONE: Edge = { height: 0, fade: 0, opacity: 0 };

/** What lies over one edge: the tint, and on an iPad the blur too. */
const Shade = ({
	height,
	fade,
	blur,
	tint,
	opacity,
	side,
}: Edge & Look & { side: "top" | "bottom" }) => {
	const color = THEME_COLORS[useColorScheme() === "dark" ? "dark" : "light"][tint];
	if (height === 0) return null;
	const stops = EASE.map((step, index) => {
		const alpha = Math.round(step * opacity * 255)
			.toString(16)
			.padStart(2, "0");
		const at = height - fade + (fade * index) / (EASE.length - 1);
		return `${color}${alpha} ${at}px`;
	});
	const direction = side === "top" ? "to bottom" : "to top";
	return (
		<View
			pointerEvents="none"
			className="absolute inset-x-0"
			style={{ height, [side]: 0 }}
		>
			{isIpad &&
				LAYERS.map(({ share, from, to }) => (
					<BackdropBlur
						key={share}
						strength={blur * share}
						fade={fade * (to - from)}
						upwards={side === "bottom"}
						style={{
							position: "absolute",
							[side]: 0,
							left: 0,
							right: 0,
							height: height - fade * (1 - to),
						}}
					/>
				))}
			<View
				className="absolute inset-0"
				style={{
					experimental_backgroundImage: `linear-gradient(${direction}, ${stops.join(", ")})`,
				}}
			/>
		</View>
	);
};

interface EdgeFadeProps extends Look {
	top: Edge;
	bottom?: Edge;
	/** Needs the background that the children lie on. */
	className: string;
	children: ReactNode;
}

/**
 * Blurs and tints the top and bottom of its children, so that they slide away under the bars there.
 * Before Android 12 there is only the tint.
 */
export const EdgeFade = ({
	top,
	bottom = NONE,
	className,
	children,
	...look
}: EdgeFadeProps) => (
	<View className="flex-1">
		<StyledEdgeBlur
			topHeight={top.height}
			topFade={top.fade}
			bottomHeight={bottom.height}
			bottomFade={bottom.fade}
			strength={look.blur}
			className={cn("flex-1", className)}
		>
			{children}
		</StyledEdgeBlur>
		<Shade side="top" {...top} {...look} />
		<Shade side="bottom" {...bottom} {...look} />
	</View>
);
