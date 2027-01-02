import { Text, type TextProps } from "react-native";

import { cn } from "@/lib/cn";

const VARIANT_CLASSES = {
	title: "text-[28px] leading-9 tracking-tight font-sans-bold",
	headline: "text-[17px] leading-6 font-sans-semibold",
	body: "text-[15px] leading-[22px]",
	callout: "text-sm leading-5",
	caption: "text-[13px] leading-[18px]",
	label: "text-[11px] leading-4 font-sans-medium",
} as const;

const TONE_CLASSES = {
	default: "text-foreground",
	muted: "text-muted",
	accent: "text-accent",
	danger: "text-danger",
	onAccent: "text-accent-foreground",
} as const;

export type AppTextProps = TextProps & {
	className?: string;
	variant?: keyof typeof VARIANT_CLASSES;
	tone?: keyof typeof TONE_CLASSES;
};

/** Every piece of text goes through this so it gets the app font and the token colors. */
export const AppText = ({
	className,
	variant = "body",
	tone = "default",
	...props
}: AppTextProps) => (
	<Text
		className={cn("font-sans", VARIANT_CLASSES[variant], TONE_CLASSES[tone], className)}
		{...props}
	/>
);
