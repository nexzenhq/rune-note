import { type ReactNode, useState } from "react";
import {
	Animated,
	type GestureResponderEvent,
	useAnimatedValue,
	View,
} from "react-native";

import type { SolarIcon } from "@/components/ui/styled";

import { BAR_BUTTON, BAR_SCROLL_PADDING, BarButton, BarDivider, BarScroll } from "./Bar";

/** Room around a tool that is held at an end of the strip. */
const PIN_GAP = 4;

interface ToolStripProps<Id extends string> {
	tools: readonly {
		id: Id;
		label: string;
		hint?: string;
		icon?: SolarIcon;
		/** Instead of an icon, such as a colour. */
		content?: ReactNode;
	}[];
	active: string;
	onPress: (id: Id, event: GestureResponderEvent) => void;
}

/**
 * The tools or colours, in a row that scrolls when it does not fit. The active one stops at the end of the
 * row instead of scrolling out of sight, and the others pass under it.
 */
export const ToolStrip = <Id extends string>({
	tools,
	active,
	onPress,
}: ToolStripProps<Id>) => {
	const scroll = useAnimatedValue(0);
	const [width, setWidth] = useState(0);

	/** How the tool at `index` moves while the row scrolls, and which end it is held at. */
	const pin = (index: number, selected: boolean) => {
		const left = BAR_SCROLL_PADDING + index * BAR_BUTTON;
		// Between these scroll positions it is in view without being held.
		const from = left + BAR_BUTTON + PIN_GAP - width;
		const to = left - PIN_GAP;
		// Not measured yet, or no room to scroll anything past it.
		if (from >= to) return null;
		return {
			// Past either end it moves along with the scrolling, which keeps it in place on screen.
			// The other tools move by 0: without an animation, Android leaves one that was held
			// where it last was.
			translateX: scroll.interpolate({
				inputRange: [from - 1, from, to, to + 1],
				outputRange: selected ? [-1, 0, 0, 1] : [0, 0, 0, 0],
			}),
			heldRight: scroll.interpolate({
				inputRange: [from - 1, from],
				outputRange: [1, 0],
				extrapolate: "clamp",
			}),
			heldLeft: scroll.interpolate({
				inputRange: [to, to + 1],
				outputRange: [0, 1],
				extrapolate: "clamp",
			}),
		};
	};

	return (
		<BarScroll
			onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
			// On the native side, so a held tool does not shake while JavaScript is busy.
			onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scroll } } }], {
				useNativeDriver: true,
			})}
		>
			{tools.map(({ id, label, hint, icon, content }, index) => {
				const selected = id === active;
				const pinned = pin(index, selected);
				return (
					<Animated.View
						key={id}
						className={selected ? "z-10 h-full" : "h-full"}
						style={pinned && { transform: [{ translateX: pinned.translateX }] }}
					>
						{pinned && selected && (
							<View pointerEvents="none" className="absolute inset-y-0 -inset-x-1 bg-bar">
								{/* Nothing to separate it from while it is alone. */}
								{width >= 2 * BAR_BUTTON && (
									<>
										<Animated.View
											className="absolute inset-y-0 left-0 justify-center"
											style={{ opacity: pinned.heldRight }}
										>
											<BarDivider />
										</Animated.View>
										<Animated.View
											className="absolute inset-y-0 right-0 justify-center"
											style={{ opacity: pinned.heldLeft }}
										>
											<BarDivider />
										</Animated.View>
									</>
								)}
							</View>
						)}
						<BarButton
							icon={icon}
							label={label}
							hint={hint}
							selected={selected}
							onPress={(event) => onPress(id, event)}
						>
							{content}
						</BarButton>
					</Animated.View>
				);
			})}
		</BarScroll>
	);
};
