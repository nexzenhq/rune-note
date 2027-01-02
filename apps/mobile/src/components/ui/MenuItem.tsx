import { Children, Fragment, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { AppText } from "./AppText";
import { CheckIcon } from "./icons";
import { Icon, type SolarIcon } from "./styled";

interface MenuItemProps {
	label: string;
	icon?: SolarIcon;
	detail?: string;
	/** Current setting or a hint, on the right. */
	value?: string;
	checked?: boolean;
	danger?: boolean;
	disabled?: boolean;
	onPress: () => void;
}

export const MenuItem = ({
	label,
	icon,
	detail,
	value,
	checked,
	danger,
	disabled,
	onPress,
}: MenuItemProps) => (
	<Pressable
		accessibilityRole="menuitem"
		accessibilityLabel={label}
		accessibilityValue={value ? { text: value } : undefined}
		accessibilityState={{ checked, disabled }}
		disabled={disabled}
		onPress={onPress}
		className={`min-h-13 flex-row items-center gap-2.5 px-5 py-2 active:bg-raised ${disabled ? "opacity-40" : ""}`}
	>
		{icon && (
			<Icon icon={icon} colorClassName={danger ? "accent-danger" : "accent-foreground"} />
		)}
		<View className="flex-1">
			<AppText tone={danger ? "danger" : "default"} className="text-base">
				{label}
			</AppText>
			{detail && (
				<AppText variant="caption" tone="muted">
					{detail}
				</AppText>
			)}
		</View>
		{value && (
			<AppText tone="muted" numberOfLines={1} className="max-w-36 text-base">
				{value}
			</AppText>
		)}
		{checked && <Icon icon={CheckIcon} colorClassName="accent-foreground" />}
	</Pressable>
);

export const MenuDivider = () => <View className="mx-5 h-px bg-foreground/15" />;

/** Rows with a hairline between them. */
export const MenuList = ({ children }: { children: ReactNode }) =>
	Children.toArray(children).map((child, index) => (
		// Rows never change places, so their position is a stable key.
		<Fragment key={index}>
			{index > 0 && <MenuDivider />}
			{child}
		</Fragment>
	));

export const MenuHeading = ({ children }: { children: string }) => (
	<AppText variant="callout" tone="muted" className="px-4 pt-3 pb-1">
		{children}
	</AppText>
);
