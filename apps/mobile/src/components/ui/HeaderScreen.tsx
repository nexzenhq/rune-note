import { type ReactNode, useState } from "react";
import { type HostInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { isIpad } from "@/lib/ipad";

import { EdgeFade } from "./EdgeFade";

/** The blurs that an iPad stacks add up to a bit more than the strongest one. */
const BLUR = isIpad ? 2 : 2.35;
/** Least room above a list, so that its first item is not blurred before it scrolls. */
const LEAST = 60;

/** How far below the status bar the fade ends. As in GoodNotes, like the rest of it. */
const END = 80;
/** How much of the whole height fades. A share, so that it looks the same under the taller status bar of a phone. */
const FADE = 0.625;

interface HeaderScreenProps {
	/** Everything that stays at the top. */
	header: ReactNode;
	/** Floats at the bottom. The list can be touched beside it. */
	footer?: ReactNode;
	/** The list, which has to leave `top` free above its first item and `bottom` below its last one. */
	children: (top: number, bottom: number) => ReactNode;
}

/** A list that scrolls away under its header and footer, softly. */
export const HeaderScreen = ({ header, footer, children }: HeaderScreenProps) => {
	const insets = useSafeAreaInsets();
	const [height, setHeight] = useState(0);
	/** Measured before the first frame is shown, so that the list does not jump. */
	const measureHeader = (view: HostInstance | null) => {
		if (view) setHeight(view.getBoundingClientRect().height);
	};
	/** The same one at the top and the bottom, so that they mirror each other. */
	const edge = {
		height: insets.top + END,
		fade: (insets.top + END) * FADE,
		opacity: 0.6,
	};
	return (
		<View className="flex-1">
			<EdgeFade
				top={edge}
				bottom={footer ? edge : undefined}
				blur={BLUR}
				tint="screen"
				className="bg-screen"
			>
				{children(Math.max(height, insets.top + LEAST), footer ? edge.height : 0)}
			</EdgeFade>
			<View
				ref={measureHeader}
				onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
				className="absolute inset-x-0 top-0"
				style={{ paddingTop: insets.top }}
			>
				{header}
			</View>
			{footer && (
				<View
					pointerEvents="box-none"
					className="absolute inset-x-0"
					style={{ bottom: Math.max(insets.bottom, 12) }}
				>
					{footer}
				</View>
			)}
		</View>
	);
};
