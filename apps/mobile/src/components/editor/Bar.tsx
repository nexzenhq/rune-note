import { type ComponentProps, createContext, type ReactNode, useContext } from "react";
import {
	Animated,
	type GestureResponderEvent,
	type LayoutChangeEvent,
	Pressable,
	View,
	type ViewStyle,
} from "react-native";

import { PopoverButton } from "@/components/ui/PopoverButton";
import { Icon, type SolarIcon } from "@/components/ui/styled";
import { cn } from "@/lib/cn";

/** Width of a `BarButton`, `w-10`. */
export const BAR_BUTTON = 40;
/** Before the first button of a `BarScroll`, `px-2`. */
export const BAR_SCROLL_PADDING = 8;

/** `nav` is the brown bar at the top, which has colours of its own. */
const BarTone = createContext<"default" | "nav">("default");

/** The same buttons sit in the brown bar or in a floating one, so they take their colour from around them. */
export const NavTone = ({ children }: { children: ReactNode }) => (
	<BarTone value="nav">{children}</BarTone>
);

/** Makes buttons as narrow as they look, for a bar that shares a small window with the iPad's window buttons. */
export const NarrowButtons = createContext(false);

interface BarButtonProps {
	label: string;
	hint?: string;
	icon?: SolarIcon;
	/** Instead of an icon, such as a colour. */
	children?: ReactNode;
	selected?: boolean;
	disabled?: boolean;
	onPress: (event: GestureResponderEvent) => void;
}

/** Toolbar button. Looks 32 wide but can be touched over the full height of the bar. */
export const BarButton = ({
	label,
	hint,
	icon,
	children,
	selected,
	disabled,
	onPress,
}: BarButtonProps) => {
	const nav = useContext(BarTone) === "nav";
	const narrow = useContext(NarrowButtons);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityHint={hint}
			accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
			disabled={disabled}
			onPress={onPress}
			className={cn(
				"h-full items-center justify-center active:opacity-60",
				narrow ? "w-8" : "w-10",
				disabled && "opacity-40",
			)}
		>
			<View className="size-8 items-center justify-center">
				{/* A view of its own: on Android a background that appears later loses its round corners. */}
				{selected && (
					<View
						className={cn(
							"absolute inset-0 rounded-lg",
							nav ? "bg-nav-foreground/20" : "bg-accent-soft",
						)}
					/>
				)}
				{icon && (
					<Icon
						icon={icon}
						colorClassName={nav ? "accent-nav-foreground" : "accent-foreground"}
					/>
				)}
				{children}
			</View>
		</Pressable>
	);
};

/** Toolbar button that opens a dropdown. */
export const BarMenu = (props: Omit<ComponentProps<typeof PopoverButton>, "as">) => (
	<PopoverButton as={BarButton} width={344} {...props} />
);

export const BarDivider = () => <View className="h-6 w-px shrink-0 bg-foreground/50" />;

/** Rounded bar that floats over the page. */
export const Pill = ({
	className,
	style,
	onLayout,
	children,
}: {
	className?: string;
	/** For a position worked out at run time. */
	style?: ViewStyle;
	onLayout?: (event: LayoutChangeEvent) => void;
	children: ReactNode;
}) => (
	<View
		onLayout={onLayout}
		className={cn(
			"h-12 shrink-0 flex-row items-center rounded-full border border-border bg-bar px-2",
			className,
		)}
		style={style}
	>
		{children}
	</View>
);

/** Tells a `BarSplit` how wide the row in one of its sections is. */
export const ContentWidth = createContext<((width: number) => void) | undefined>(
	undefined,
);

/** Row that scrolls sideways when it does not fit, and fades out at both ends. */
export const BarScroll = ({
	children,
	...props
}: Pick<
	ComponentProps<typeof Animated.ScrollView>,
	"children" | "onLayout" | "onScroll"
>) => {
	const onContentWidth = useContext(ContentWidth);
	return (
		<View className="h-full min-w-0 shrink">
			<Animated.ScrollView
				{...props}
				onContentSizeChange={onContentWidth}
				horizontal
				showsHorizontalScrollIndicator={false}
				keyboardShouldPersistTaps="handled"
				contentContainerClassName="h-full items-center px-2"
			>
				{children}
			</Animated.ScrollView>
			<View
				pointerEvents="none"
				className="absolute inset-y-0 left-0 w-2 bg-linear-to-r from-bar to-bar/0"
			/>
			<View
				pointerEvents="none"
				className="absolute inset-y-0 right-0 w-2 bg-linear-to-l from-bar to-bar/0"
			/>
		</View>
	);
};
