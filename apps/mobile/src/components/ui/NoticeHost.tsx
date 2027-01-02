import { useEffect } from "react";
import { Animated, View, useAnimatedValue } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { clearNotice, useNoticeStore } from "@/stores/notice-store";

import { AppText } from "./AppText";

const Notice = ({ message }: { message: string }) => {
	const opacity = useAnimatedValue(0);
	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- fades in natively and hides on a timer, both outside React
	useEffect(() => {
		Animated.timing(opacity, {
			toValue: 1,
			duration: 200,
			useNativeDriver: true,
		}).start();
		const timer = setTimeout(clearNotice, 3200);
		return () => clearTimeout(timer);
	}, [opacity]);
	return (
		<Animated.View style={{ opacity }}>
			<View
				accessibilityLiveRegion="polite"
				className="max-w-md rounded-2xl bg-foreground px-5 py-3"
			>
				<AppText variant="callout" className="text-center text-screen">
					{message}
				</AppText>
			</View>
		</Animated.View>
	);
};

/** Shows the current notice for a few seconds. */
export const NoticeHost = () => {
	const { message, key } = useNoticeStore();
	const insets = useSafeAreaInsets();
	if (!message) return null;
	return (
		<View
			pointerEvents="none"
			className="absolute inset-x-0 items-center px-6"
			style={{ bottom: insets.bottom + 84 }}
		>
			<Notice key={key} message={message} />
		</View>
	);
};
