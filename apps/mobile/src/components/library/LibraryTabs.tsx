import { DocumentsIcon, MagnifierIcon, StarIcon } from "@/components/ui/icons";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { useCallback } from "react";
import { Pressable, View } from "react-native";
import Animated, {
	makeMutable,
	useAnimatedStyle,
	withTiming,
} from "react-native-reanimated";

import { AppText } from "@/components/ui/AppText";
import { Icon, type SolarIcon } from "@/components/ui/styled";
import { MOVE } from "@/lib/motion";

export type LibraryTab = "/" | "/search" | "/favorites";

const TABS: { href: LibraryTab; label: string; icon: SolarIcon }[] = [
	{ href: "/", label: "Documents", icon: DocumentsIcon },
	{ href: "/search", label: "Search", icon: MagnifierIcon },
	{ href: "/favorites", label: "Favourites", icon: StarIcon },
];

/**
 * Which tab the fill is on, or between. Every screen has tabs of its own, and they all follow this one, so the fill
 * slides on while one screen takes the place of another.
 */
const position = makeMutable(0);
let target = 0;

/** Called when a tab is touched, and by every screen that comes into view. Only the first call starts the slide. */
const slideTo = (index: number) => {
	if (index === target) return;
	target = index;
	position.set(withTiming(index, MOVE));
};

interface LibraryTabsProps {
	/** The tab of the screen these are on. Not read from the address, which would redraw every copy on each move. */
	current: LibraryTab;
	/** Whether the screen lies on top of that tab, like a folder, so touching the tab closes it. */
	onTop?: boolean;
}

/** Floating pill, see-through like the menus. It has no blur of its own: `HeaderScreen` already blurs what is behind it. */
export const LibraryTabs = ({ current, onTop }: LibraryTabsProps) => {
	const router = useRouter();
	const navigation = useNavigation();
	const fill = useAnimatedStyle(() => ({
		transform: [{ translateX: `${position.get() * 100}%` }],
	}));
	// Going back also changes the tab.
	useFocusEffect(
		useCallback(() => slideTo(TABS.findIndex(({ href }) => href === current)), [current]),
	);
	return (
		<View
			accessibilityRole="tablist"
			className="mx-3 flex-row self-center rounded-full border border-border bg-menu p-1"
		>
			<View className="shrink flex-row">
				<Animated.View style={fill} className="absolute inset-y-0 left-0 w-1/3">
					<View className="flex-1 rounded-full bg-accent-soft" />
				</Animated.View>
				{TABS.map(({ href, label, icon }, index) => {
					const selected = href === current;
					const open = () => {
						// The press that follows the touch finds this screen closed or covered already.
						if ((selected && !onTop) || !navigation.isFocused()) return;
						slideTo(index);
						// Closes an open folder, where `navigate` would put more tabs on top of it.
						router.dismissTo(href);
					};
					return (
						<Pressable
							key={href}
							accessibilityRole="tab"
							accessibilityLabel={label}
							accessibilityState={{ selected }}
							// As soon as the finger is down, to feel quick. Screen readers only send the press.
							onPressIn={open}
							onPress={open}
							className="h-15 w-27 shrink items-center justify-center gap-0.5 active:opacity-60"
						>
							<Icon
								icon={icon}
								size={25}
								colorClassName={selected ? "accent-accent" : "accent-foreground"}
							/>
							<AppText variant="label" tone={selected ? "accent" : "default"}>
								{label}
							</AppText>
						</Pressable>
					);
				})}
			</View>
		</View>
	);
};
