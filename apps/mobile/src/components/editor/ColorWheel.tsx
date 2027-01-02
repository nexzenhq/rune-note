import { Path, Svg } from "react-native-svg";

import { hsvToHex } from "@/lib/color";

const SLICES = 24;
const RADIUS = 10;

const point = (slice: number) => {
	const angle = (slice / SLICES) * 2 * Math.PI;
	return `${(RADIUS + RADIUS * Math.sin(angle)).toFixed(2)} ${(RADIUS - RADIUS * Math.cos(angle)).toFixed(2)}`;
};

const WEDGES = Array.from({ length: SLICES }, (_, slice) => ({
	// Slightly too wide, so no gaps show between them.
	d: `M${RADIUS} ${RADIUS}L${point(slice)}A${RADIUS} ${RADIUS} 0 0 1 ${point(slice + 1.2)}Z`,
	fill: hsvToHex({ h: (slice / SLICES) * 360, s: 1, v: 1 }),
}));

/** All hues in a circle, for the button that opens the colour picker. */
export const ColorWheel = () => (
	<Svg width={RADIUS * 2} height={RADIUS * 2}>
		{WEDGES.map((wedge) => (
			<Path key={wedge.fill} {...wedge} />
		))}
	</Svg>
);
