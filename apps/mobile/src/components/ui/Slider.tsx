import { useState } from "react";
import { type GestureResponderEvent, View } from "react-native";

import { AppText } from "./AppText";

interface SliderProps {
	label: string;
	value: number;
	min?: number;
	max?: number;
	/** Text on the right, such as `0.5 mm`. */
	format: (value: number) => string;
	onChange: (value: number) => void;
}

export const Slider = ({
	label,
	value,
	min = 0,
	max = 1,
	format,
	onChange,
}: SliderProps) => {
	const [width, setWidth] = useState(0);
	const ratio = Math.min(1, Math.max(0, (value - min) / (max - min)));
	const handleTouch = (event: GestureResponderEvent) => {
		if (width === 0) return;
		const next = Math.min(1, Math.max(0, event.nativeEvent.locationX / width));
		onChange(min + next * (max - min));
	};
	const step = (direction: 1 | -1) =>
		onChange(Math.min(max, Math.max(min, value + (direction * (max - min)) / 20)));
	return (
		<View className="gap-1 px-4 py-2">
			<View className="flex-row justify-between">
				<AppText variant="callout">{label}</AppText>
				<AppText variant="callout" tone="muted">
					{format(value)}
				</AppText>
			</View>
			<View
				accessible
				accessibilityRole="adjustable"
				accessibilityLabel={label}
				accessibilityValue={{ text: format(value) }}
				accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
				onAccessibilityAction={(event) =>
					step(event.nativeEvent.actionName === "increment" ? 1 : -1)
				}
				className="h-9 justify-center"
				onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
				onStartShouldSetResponder={() => true}
				onMoveShouldSetResponder={() => true}
				onResponderTerminationRequest={() => false}
				onResponderGrant={handleTouch}
				onResponderMove={handleTouch}
			>
				<View pointerEvents="none" className="h-1.5 rounded-full bg-raised">
					<View
						className="h-full rounded-full bg-accent"
						style={{ width: `${ratio * 100}%` }}
					/>
				</View>
				<View
					pointerEvents="none"
					className="absolute size-5 -translate-x-2.5 rounded-full border-2 border-card bg-accent shadow-md"
					style={{ left: `${ratio * 100}%` }}
				/>
			</View>
		</View>
	);
};
