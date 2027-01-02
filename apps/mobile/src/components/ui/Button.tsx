import { ActivityIndicator, Pressable } from "react-native";

import { cn } from "@/lib/cn";

import { AppText } from "./AppText";

interface ButtonProps {
	label: string;
	onPress: () => void;
	tone?: "primary" | "secondary" | "danger";
	disabled?: boolean;
	loading?: boolean;
	className?: string;
}

/** [container, label, spinner] classes per tone. */
const TONE_CLASSES = {
	primary: ["bg-accent-soft", "text-foreground", "accent-foreground"],
	secondary: ["bg-raised", "text-foreground", "accent-foreground"],
	danger: ["bg-raised", "text-danger", "accent-danger"],
} as const;

export const Button = ({
	label,
	onPress,
	tone = "secondary",
	disabled,
	loading,
	className,
}: ButtonProps) => {
	const [containerClass, labelClass, spinnerClass] = TONE_CLASSES[tone];
	const inactive = Boolean(disabled || loading);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={label}
			accessibilityState={{ disabled: inactive, busy: Boolean(loading) }}
			disabled={inactive}
			onPress={onPress}
			className={cn(
				"min-h-11 flex-row items-center justify-center gap-2 rounded-xl px-5 active:scale-[0.97]",
				containerClass,
				disabled && "opacity-40",
				className,
			)}
		>
			{loading && <ActivityIndicator size="small" colorClassName={spinnerClass} />}
			<AppText className={cn("font-sans-semibold", labelClass)}>{label}</AppText>
		</Pressable>
	);
};
