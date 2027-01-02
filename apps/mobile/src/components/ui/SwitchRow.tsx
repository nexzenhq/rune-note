import { Pressable, View } from "react-native";

import { cn } from "@/lib/cn";

import { AppText } from "./AppText";

interface SwitchRowProps {
	label: string;
	detail?: string;
	value: boolean;
	onChange: (value: boolean) => void;
}

export const SwitchRow = ({ label, detail, value, onChange }: SwitchRowProps) => (
	<Pressable
		accessibilityRole="switch"
		accessibilityLabel={label}
		accessibilityState={{ checked: value }}
		onPress={() => onChange(!value)}
		className="min-h-12 flex-row items-center gap-3 px-4 py-2 active:bg-raised"
	>
		<View className="flex-1">
			<AppText>{label}</AppText>
			{detail && (
				<AppText variant="caption" tone="muted">
					{detail}
				</AppText>
			)}
		</View>
		<View
			className={cn(
				"h-7 w-12 justify-center rounded-full px-0.5",
				value ? "items-end bg-accent" : "items-start bg-raised",
			)}
		>
			<View
				className={cn("size-6 rounded-full shadow-sm", value ? "bg-card" : "bg-muted")}
			/>
		</View>
	</Pressable>
);
