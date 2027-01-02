import { useSyncExternalStore } from "react";
import { View } from "react-native";

import { isIpad } from "@/lib/ipad";
import { RihaInk } from "@/modules/riha-ink";

const subscribe = (onChange: () => void) => {
	if (!isIpad) return () => {};
	const listener = RihaInk.addListener("onWindowControlsChange", onChange);
	return () => listener.remove();
};

/**
 * iPadOS draws the close, minimise and resize buttons of a resized window over the app's top left corner.
 * `width` is the room to leave for them and `middle` their distance from the top of the window. Both are
 * 0 when there are none. Most headers have their middle there already, as it is 22 below the safe area.
 */
export const useWindowControls = () => ({
	width: useSyncExternalStore(subscribe, () =>
		isIpad ? RihaInk.windowControls()[0] : 0,
	),
	middle: useSyncExternalStore(subscribe, () =>
		isIpad ? RihaInk.windowControls()[1] : 0,
	),
});

/** Put this first in any row at the top of a screen. It takes no room where there are no window buttons. */
export const WindowControlsSpace = () => {
	const { width } = useWindowControls();
	return width > 0 ? <View style={{ width }} /> : null;
};
