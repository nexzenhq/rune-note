import {
	AddIcon,
	ArrowLeftIcon,
	CheckCircleIcon,
	CloseIcon,
	ListUnorderedIcon,
	MoveToFolderIcon,
	SettingsIcon,
	TrashIcon,
	TuningIcon,
} from "@/components/ui/icons";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { FlatList, Pressable, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { UpdateBanner } from "@/components/UpdateBanner";
import { AppText } from "@/components/ui/AppText";
import { HeaderScreen } from "@/components/ui/HeaderScreen";
import { IconButton } from "@/components/ui/IconButton";
import { MenuItem } from "@/components/ui/MenuItem";
import { type Anchor, measure } from "@/components/ui/Popover";
import { PopoverButton } from "@/components/ui/PopoverButton";
import { Segmented } from "@/components/ui/Segmented";
import { Icon } from "@/components/ui/styled";
import { WindowControlsSpace } from "@/components/ui/WindowControlsSpace";
import { cn } from "@/lib/cn";
import { itemDetail, sortItems } from "@/lib/library-view";
import { toggleStar, trashItems, useLibraryStore } from "@/stores/library-store";
import { updateSettings, useSettingsStore } from "@/stores/settings-store";
import type { LibraryItem } from "@/types/library";

import { ItemCard } from "./ItemCard";
import { ItemMenu } from "./ItemMenu";
import { type LibraryTab, LibraryTabs } from "./LibraryTabs";
import { MoveDialog } from "./MoveDialog";
import { NewMenu } from "./NewMenu";

interface LibraryScreenProps {
	/** Selected at the bottom. */
	tab: LibraryTab;
	title: string;
	items: LibraryItem[];
	/** Where new things go. Leave out on screens that only show existing items. */
	folder?: { id: string | null };
	showBack?: boolean;
	empty: ReactNode;
}

const SORTS = [
	{ value: "date", label: "Date" },
	{ value: "name", label: "Name" },
	{ value: "type", label: "Type" },
] as const;

const NewCard = ({
	width,
	list,
	onPress,
}: {
	width: number;
	list: boolean;
	onPress: (anchor: Anchor) => void;
}) => {
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel="New"
			onPress={(event) => measure(event, onPress)}
			style={list ? undefined : { width }}
			className={
				list
					? "flex-row items-center gap-4 border-b border-border py-3"
					: "items-center gap-2"
			}
		>
			<View
				className={list ? "w-12 items-center" : "justify-end"}
				style={list ? undefined : { height: width * 1.18 }}
			>
				<View
					className="items-center justify-center rounded-xl border-2 border-dashed border-accent bg-accent-soft"
					style={
						list ? { width: 44, height: 44 } : { width: width * 0.74, height: width * 1 }
					}
				>
					<Icon icon={AddIcon} size={list ? 22 : 34} colorClassName="accent-accent" />
				</View>
			</View>
			<AppText
				variant="callout"
				tone="accent"
				className={cn("font-sans-semibold", !list && "min-h-11")}
			>
				New
			</AppText>
		</Pressable>
	);
};

/** Shared by Documents, folders and Favourites. */
export const LibraryScreen = ({
	tab,
	title,
	items,
	folder,
	showBack,
	empty,
}: LibraryScreenProps) => {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const window = useWindowDimensions();
	const { sort, layout } = useSettingsStore();
	const library = useLibraryStore((state) => state.items);
	const [newAnchor, setNewAnchor] = useState<Anchor | null>(null);
	const [menu, setMenu] = useState<{ item: LibraryItem; anchor: Anchor } | null>(null);
	const [selection, setSelection] = useState<string[] | null>(null);
	const [moving, setMoving] = useState(false);

	const list = layout === "list";
	const padding = window.width >= 600 ? 28 : 16;
	const available = window.width - insets.left - insets.right - padding * 2;
	const columns = list ? 1 : Math.max(2, Math.floor(available / 210));
	const cell = available / columns;
	const sorted = sortItems(items, sort);
	const data: (LibraryItem | null)[] = folder && !selection ? [null, ...sorted] : sorted;

	const toggle = (id: string) =>
		setSelection((current) =>
			current?.includes(id)
				? current.filter((other) => other !== id)
				: [...(current ?? []), id],
		);
	const handleOpen = (item: LibraryItem) => {
		if (selection) return toggle(item.id);
		router.push({
			pathname: item.kind === "folder" ? "/folder/[id]" : "/note/[id]",
			params: { id: item.id },
		});
	};

	return (
		<View className="flex-1 bg-screen">
			<HeaderScreen
				footer={<LibraryTabs current={tab} onTop={showBack} />}
				header={
					<>
						<View
							className="flex-row items-center px-2"
							style={{
								paddingLeft: insets.left + 8,
								paddingRight: insets.right + 8,
							}}
						>
							<WindowControlsSpace />
							{selection ? (
								<>
									<IconButton
										icon={CloseIcon}
										label="Stop selecting"
										onPress={() => setSelection(null)}
									/>
									<AppText variant="headline" className="flex-1 px-2">
										{selection.length} selected
									</AppText>
									<IconButton
										icon={MoveToFolderIcon}
										label="Move"
										disabled={selection.length === 0}
										onPress={() => setMoving(true)}
									/>
									<IconButton
										icon={TrashIcon}
										label="Move to trash"
										disabled={selection.length === 0}
										onPress={() => {
											trashItems(selection);
											setSelection(null);
										}}
									/>
								</>
							) : (
								<>
									{showBack && (
										<IconButton
											icon={ArrowLeftIcon}
											label="Back"
											tone="accent"
											onPress={() => router.back()}
										/>
									)}
									<AppText variant="title" numberOfLines={1} className="flex-1 px-4 py-2">
										{title}
									</AppText>
									<IconButton
										icon={CheckCircleIcon}
										label="Select"
										onPress={() => setSelection([])}
									/>
									<PopoverButton icon={SettingsIcon} label="Settings" width={240}>
										{(close) => (
											<>
												<MenuItem
													icon={TuningIcon}
													label="Settings"
													onPress={() => {
														close();
														router.push("/settings");
													}}
												/>
												<MenuItem
													icon={TrashIcon}
													label="Trash"
													onPress={() => {
														close();
														router.push("/trash");
													}}
												/>
											</>
										)}
									</PopoverButton>
								</>
							)}
						</View>
						<UpdateBanner />
						<View className="flex-row items-center px-4 pt-2">
							<View className="size-11" />
							<View className="flex-1 items-center">
								<Segmented
									className="w-full max-w-72"
									options={SORTS}
									value={sort}
									onChange={(value) => updateSettings({ sort: value })}
								/>
							</View>
							<IconButton
								icon={ListUnorderedIcon}
								label={list ? "Show as grid" : "Show as list"}
								selected={list}
								onPress={() => updateSettings({ layout: list ? "grid" : "list" })}
							/>
						</View>
					</>
				}
			>
				{(top, bottom) => (
					<FlatList
						key={columns}
						data={data}
						numColumns={columns}
						keyExtractor={(item) => item?.id ?? "new"}
						contentContainerStyle={{
							paddingLeft: padding + insets.left,
							paddingRight: padding + insets.right,
							paddingTop: top + 20,
							paddingBottom: bottom,
							gap: list ? 0 : 18,
						}}
						ListEmptyComponent={<View className="items-center px-8 py-24">{empty}</View>}
						renderItem={({ item }) =>
							item ? (
								<ItemCard
									item={item}
									layout={layout}
									width={cell}
									detail={itemDetail(item, library)}
									selected={selection?.includes(item.id)}
									onPress={() => handleOpen(item)}
									onLongPress={() => toggle(item.id)}
									onMenu={selection ? undefined : (anchor) => setMenu({ item, anchor })}
									onStar={selection ? undefined : () => toggleStar(item.id)}
								/>
							) : (
								<NewCard width={cell} list={list} onPress={setNewAnchor} />
							)
						}
					/>
				)}
			</HeaderScreen>
			{newAnchor && folder && (
				<NewMenu
					parentId={folder.id}
					anchor={newAnchor}
					onClose={() => setNewAnchor(null)}
				/>
			)}
			{menu && <ItemMenu {...menu} onClose={() => setMenu(null)} />}
			{moving && selection && (
				<MoveDialog
					ids={selection}
					onClose={() => {
						setMoving(false);
						setSelection(null);
					}}
				/>
			)}
		</View>
	);
};
