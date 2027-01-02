import { type GestureResponderEvent, Pressable } from "react-native";

import { cn } from "@/lib/cn";

import { Icon, type SolarIcon } from "./styled";

export interface IconButtonProps {
	icon: SolarIcon;
	label: string;
	onPress: (event: GestureResponderEvent) => void;
	selected?: boolean;
	disabled?: boolean;
	tone?: "default" | "accent" | "muted";
	size?: number;
	className?: string;
}

const TONE_CLASSES = {
	default: "accent-foreground",
	accent: "accent-accent",
	muted: "accent-muted",
} as const;

/** 44pt square button. `label` is read aloud by screen readers. The editor's toolbars use `BarButton`. */
export const IconButton = ({
	icon,
	label,
	onPress,
	selected,
	disabled,
	tone = "default",
	size = 22,
	className,
}: IconButtonProps) => (
	<Pressable
		accessibilityRole="button"
		accessibilityLabel={label}
		accessibilityState={{ selected: Boolean(selected), disabled: Boolean(disabled) }}
		disabled={disabled}
		onPress={onPress}
		className={cn(
			"size-11 items-center justify-center rounded-xl active:bg-raised",
			selected && "bg-accent-soft",
			disabled && "opacity-30",
			className,
		)}
	>
		<Icon icon={icon} size={size} colorClassName={TONE_CLASSES[tone]} />
	</Pressable>
);
