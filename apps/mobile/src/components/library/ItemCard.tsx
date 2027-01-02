import {
	AltArrowDownIcon,
	CheckCircleIcon,
	FolderWithFilesIcon,
	StarIcon,
	StarOutlineIcon,
} from "@/components/ui/icons";
import { Pressable, View } from "react-native";

import { PageThumb } from "@/components/PageThumb";
import { AppText } from "@/components/ui/AppText";
import { type Anchor, measure } from "@/components/ui/Popover";
import { Icon } from "@/components/ui/styled";
import { cn } from "@/lib/cn";
import type { LibraryItem } from "@/types/library";

interface ItemCardProps {
	item: LibraryItem;
	layout: "grid" | "list";
	/** Column width in grid layout. */
	width: number;
	selected?: boolean;
	/** Extra line under the title. */
	detail: string;
	onPress: () => void;
	onLongPress?: () => void;
	onMenu?: (anchor: Anchor) => void;
	onStar?: () => void;
}

const FolderArt = ({ color, size }: { color: string; size: number }) => (
	<View style={{ width: size, height: size * 0.78 }}>
		<View
			className="absolute top-0 left-0 rounded-t-lg opacity-80"
			style={{ backgroundColor: color, width: size * 0.44, height: size * 0.2 }}
		/>
		<View
			className="absolute inset-x-0 bottom-0 items-center justify-center rounded-xl rounded-tl-none shadow-md"
			style={{ backgroundColor: color, top: size * 0.1 }}
		>
			<Icon icon={FolderWithFilesIcon} size={size * 0.26} colorClassName="accent-white" />
		</View>
	</View>
);

const Art = ({ item, size }: { item: LibraryItem; size: number }) => {
	if (item.kind === "folder") return <FolderArt color={item.color} size={size} />;
	const cover = item.pages[0];
	if (!cover) return null;
	const width = cover.height > cover.width ? size * 0.92 : size;
	return <PageThumb page={cover} width={width} />;
};

export const ItemCard = ({
	item,
	layout,
	width,
	selected,
	detail,
	onPress,
	onLongPress,
	onMenu,
	onStar,
}: ItemCardProps) => {
	const list = layout === "list";
	// The plain muted star would vanish against a coloured folder, and against paper in the dark theme.
	const onFolder = !list && item.kind === "folder";
	const plainStar = list ? "accent-muted" : "accent-nav/70";
	const star = onStar && (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`${item.starred ? "Remove" : "Add"} ${item.title} ${item.starred ? "from" : "to"} favourites`}
			onPress={onStar}
			className={cn(
				"size-11 items-center justify-center",
				!list && "absolute top-0 right-0",
				onFolder && "top-2",
			)}
		>
			<Icon
				icon={item.starred ? StarIcon : StarOutlineIcon}
				size={20}
				colorClassName={
					onFolder ? "accent-white" : item.starred ? "accent-accent" : plainStar
				}
			/>
		</Pressable>
	);
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={`${item.kind === "folder" ? "Folder" : "Note"} ${item.title}`}
			accessibilityState={{ selected }}
			onPress={onPress}
			onLongPress={onLongPress}
			style={list ? undefined : { width }}
			className={cn(
				"active:opacity-80",
				list
					? "flex-row items-center gap-4 border-b border-border py-3"
					: "items-center gap-2",
			)}
		>
			<View
				className={cn("items-center justify-end", list && "w-12")}
				style={list ? undefined : { height: width * 1.18 }}
			>
				<View>
					<Art item={item} size={list ? 44 : width * 0.8} />
					{!list && star}
				</View>
				{selected && (
					<View className="absolute right-1 bottom-1 rounded-full bg-accent">
						<Icon
							icon={CheckCircleIcon}
							size={28}
							colorClassName="accent-accent-foreground"
						/>
					</View>
				)}
			</View>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`Options for ${item.title}`}
				disabled={!onMenu}
				onPress={(event) => onMenu && measure(event, onMenu)}
				hitSlop={6}
				className={cn(
					"min-h-11",
					list ? "flex-1 flex-row items-center" : "w-full items-center",
				)}
			>
				<View className={cn("max-w-full flex-row items-center gap-1", list && "flex-1")}>
					<AppText
						variant="callout"
						numberOfLines={2}
						className="shrink font-sans-medium"
					>
						{item.title}
					</AppText>
					{onMenu && (
						<Icon icon={AltArrowDownIcon} size={14} colorClassName="accent-accent" />
					)}
				</View>
				<AppText variant="label" tone="muted" numberOfLines={1}>
					{detail}
				</AppText>
			</Pressable>
			{list && star}
		</Pressable>
	);
};
