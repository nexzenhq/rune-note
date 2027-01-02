import { useRef, useState } from "react";
import { type GestureResponderEvent, View } from "react-native";

import { fromArgb } from "@/lib/color";

const RING = 88;

interface EyedropperProps {
	/** Colour int of the page at a point of the canvas, or null beside the pages. */
	colorAt: (x: number, y: number) => Promise<number | null>;
	onPick: (hex: string) => void;
}

/** Lies over the canvas. A ring around the finger shows the colour under it, and letting go picks it. */
export const Eyedropper = ({ colorAt, onPick }: EyedropperProps) => {
	const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
	const [color, setColor] = useState<string | null>(null);
	const reading = useRef(false);

	const read = async ({ x, y }: { x: number; y: number }) => {
		const argb = await colorAt(x, y);
		return argb === null ? null : fromArgb(argb);
	};

	const handleMove = async ({ nativeEvent }: GestureResponderEvent) => {
		const at = { x: nativeEvent.locationX, y: nativeEvent.locationY };
		setPoint(at);
		// One at a time, so they do not pile up behind the finger.
		if (reading.current) return;
		reading.current = true;
		try {
			setColor(await read(at));
		} finally {
			reading.current = false;
		}
	};

	const handleRelease = async ({ nativeEvent }: GestureResponderEvent) => {
		const hex = await read({ x: nativeEvent.locationX, y: nativeEvent.locationY });
		setPoint(null);
		if (hex) onPick(hex);
	};

	return (
		<View
			accessibilityLabel="Touch the page to pick a colour"
			className="absolute inset-0"
			onStartShouldSetResponder={() => true}
			onResponderGrant={(event) => void handleMove(event)}
			onResponderMove={(event) => void handleMove(event)}
			onResponderRelease={(event) => void handleRelease(event)}
			onResponderTerminate={() => setPoint(null)}
		>
			{point && (
				// Open in the middle: Android reads the colour from the screen.
				<View
					pointerEvents="none"
					className="absolute rounded-full border border-foreground"
					style={{
						width: RING,
						height: RING,
						left: point.x - RING / 2,
						top: point.y - RING / 2,
					}}
				>
					{/* A dark line and a light one, so the ring stands out on any paper. */}
					<View className="flex-1 rounded-full border-2 border-bar">
						<View
							className="flex-1 rounded-full border-[12px] border-bar"
							style={color ? { borderColor: color } : undefined}
						/>
					</View>
				</View>
			)}
		</View>
	);
};
