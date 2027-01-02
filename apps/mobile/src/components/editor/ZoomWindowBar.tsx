import {
	ArrowLeftIcon,
	ArrowRightIcon,
	ArrowToDownLeftIcon,
	CloseIcon,
} from "@/components/ui/icons";
import { View } from "react-native";

import { BarButton, Pill } from "./Bar";

interface ZoomWindowBarProps {
	/** Distance from the bottom of the canvas. */
	bottom: number;
	onStep: (direction: "forward" | "back" | "line") => void;
	onClose: () => void;
}

/** Height of the writing strip, which takes a share of the canvas. Matches `ZoomWindow.layout` in Kotlin and Swift. */
export const stripHeight = (canvasHeight: number) => Math.min(canvasHeight * 0.4, 280);

/** Buttons that sit on top of the magnified writing strip. */
export const ZoomWindowBar = ({ bottom, onStep, onClose }: ZoomWindowBarProps) => (
	<View className="absolute right-3" style={{ bottom }}>
		<Pill>
			<BarButton icon={ArrowLeftIcon} label="Move back" onPress={() => onStep("back")} />
			<BarButton
				icon={ArrowRightIcon}
				label="Move forward"
				onPress={() => onStep("forward")}
			/>
			<BarButton
				icon={ArrowToDownLeftIcon}
				label="Next line"
				onPress={() => onStep("line")}
			/>
			<BarButton icon={CloseIcon} label="Close zoom window" onPress={onClose} />
		</Pill>
	</View>
);
