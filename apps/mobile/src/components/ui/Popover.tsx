import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import {
	Dimensions,
	type GestureResponderEvent,
	Modal,
	Pressable,
	ScrollView,
	useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Panel, PANEL_GAP } from "./Panel";

export interface Anchor {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface PopoverProps {
	/** What to point at, or null while closed. */
	anchor: Anchor | null;
	onClose: () => void;
	width?: number;
	children: ReactNode;
}

const MARGIN = 10;
/** A panel by the left side of the screen starts this far before what it points at. */
export const PANEL_LEAD = 34;

/** Panel that opens next to a button and points at it: below it if there is room, otherwise above. */
export const Popover = ({ anchor, onClose, width = 320, children }: PopoverProps) => {
	const window = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const [height, setHeight] = useState(0);
	const open = anchor !== null;
	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- a new window size moves the button, or takes it away, and the panel would point at nothing
	useEffect(() => {
		if (!open) return;
		const change = Dimensions.addEventListener("change", onClose);
		return () => change.remove();
	}, [open, onClose]);
	if (!anchor) return null;

	const panelWidth = Math.min(width, window.width - MARGIN * 2);
	const center = anchor.x + anchor.width / 2;
	const start = center - panelWidth / 2;
	const left = Math.min(
		start < MARGIN ? Math.max(MARGIN, center - PANEL_LEAD) : start,
		window.width - panelWidth - MARGIN,
	);
	const below =
		window.height - insets.bottom - anchor.y - anchor.height - PANEL_GAP - MARGIN;
	const above = anchor.y - insets.top - PANEL_GAP - MARGIN;
	const opensDown = height <= below || below >= above;
	const maxHeight = Math.max(120, opensDown ? below : above);
	const panelHeight = Math.min(height, maxHeight);
	const top = opensDown
		? anchor.y + anchor.height + PANEL_GAP
		: anchor.y - PANEL_GAP - panelHeight;

	return (
		<Modal
			transparent
			// A closing fade would swallow the first pen strokes made after the panel.
			animationType="none"
			statusBarTranslucent
			navigationBarTranslucent
			supportedOrientations={["portrait", "landscape"]}
			onRequestClose={onClose}
		>
			<Pressable
				accessibilityLabel="Close"
				className="absolute inset-0"
				onPressIn={onClose}
				onPress={onClose}
			/>
			<Panel
				left={left}
				top={top}
				width={panelWidth}
				height={panelHeight}
				maxHeight={maxHeight}
				target={center}
				up={opensDown}
			>
				<ScrollView
					keyboardShouldPersistTaps="handled"
					// With the line around it.
					onContentSizeChange={(_, next) => setHeight(next + 2)}
				>
					{children}
				</ScrollView>
			</Panel>
		</Modal>
	);
};

/** An icon, and the marked background of a tool or colour. */
type AnchorSize = 20 | 32;

/**
 * Measures whatever was pressed, for `Popover`. Call it from an `onPress`. With a `size` the anchor
 * is that large and in the middle, as buttons can be touched over more than what they show.
 */
export const measure = (
	{ currentTarget }: Pick<GestureResponderEvent, "currentTarget">,
	done: (anchor: Anchor) => void,
	size?: AnchorSize,
) => {
	if (typeof currentTarget === "number") return;
	// Not `measureInWindow`: while iPadOS resizes the window that can keep a place from halfway.
	currentTarget.measure((_x, _y, width, height, x, y) =>
		done(
			size
				? {
						x: x + (width - size) / 2,
						y: y + (height - size) / 2,
						width: size,
						height: size,
					}
				: { x, y, width, height },
		),
	);
};

/** Closes a panel that stays open by itself, such as the search in a note. */
export const CloseOpenPanel = createContext(() => {});

/** `measure` for opening a popover, which closes what was open. */
export const useMeasure = (): typeof measure => {
	const closeOpenPanel = useContext(CloseOpenPanel);
	return (event, done, size) => {
		closeOpenPanel();
		measure(event, done, size);
	};
};
