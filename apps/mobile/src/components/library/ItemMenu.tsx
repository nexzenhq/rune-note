import {
	CopyIcon,
	FileSendIcon,
	MoveToFolderIcon,
	PenLineIcon,
	StarIcon,
	TrashIcon,
} from "@/components/ui/icons";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { MenuDivider, MenuItem } from "@/components/ui/MenuItem";
import { type Anchor, Popover } from "@/components/ui/Popover";
import { PromptDialog } from "@/components/ui/PromptDialog";
import { AppText } from "@/components/ui/AppText";
import { FOLDER_COLORS } from "@/lib/design-tokens";
import { sharePdf } from "@/services/files";
import {
	duplicateItem,
	recolorFolder,
	renameItem,
	toggleStar,
	trashItems,
} from "@/stores/library-store";
import { attempt, notify } from "@/stores/notice-store";
import type { LibraryItem } from "@/types/library";

import { MoveDialog } from "./MoveDialog";

interface ItemMenuProps {
	item: LibraryItem;
	anchor: Anchor;
	onClose: () => void;
}

/** Everything you can do with one folder or document. */
export const ItemMenu = ({ item, anchor, onClose }: ItemMenuProps) => {
	const [step, setStep] = useState<"menu" | "rename" | "move">("menu");
	const run = (action: () => void) => () => {
		onClose();
		action();
	};
	if (step === "rename") {
		return (
			<PromptDialog
				title="Rename"
				action="Save"
				initial={item.title}
				onSubmit={(title) => renameItem(item.id, title)}
				onClose={onClose}
			/>
		);
	}
	if (step === "move") return <MoveDialog ids={[item.id]} onClose={onClose} />;
	return (
		<Popover anchor={anchor} onClose={onClose} width={260}>
			<View className="px-4 pt-3 pb-2">
				<AppText variant="caption" tone="muted" numberOfLines={1}>
					{item.title}
				</AppText>
			</View>
			<MenuItem icon={PenLineIcon} label="Rename" onPress={() => setStep("rename")} />
			<MenuItem
				icon={StarIcon}
				label={item.starred ? "Remove from favourites" : "Add to favourites"}
				onPress={run(() => toggleStar(item.id))}
			/>
			<MenuItem icon={MoveToFolderIcon} label="Move" onPress={() => setStep("move")} />
			<MenuItem
				icon={CopyIcon}
				label="Duplicate"
				onPress={run(() => void attempt(() => duplicateItem(item.id)))}
			/>
			{item.kind === "document" ? (
				<MenuItem
					icon={FileSendIcon}
					label="Export as PDF"
					onPress={run(() => {
						notify("Preparing PDF");
						void attempt(() => sharePdf(item));
					})}
				/>
			) : (
				<View className="flex-row items-center gap-3 px-4 py-3">
					{FOLDER_COLORS.map((color) => (
						<Pressable
							key={color}
							accessibilityRole="button"
							accessibilityLabel={`Folder colour ${color}`}
							onPress={run(() => recolorFolder(item.id, color))}
							className="size-7 rounded-full"
							style={{ backgroundColor: color }}
						/>
					))}
				</View>
			)}
			<MenuDivider />
			<MenuItem
				icon={TrashIcon}
				danger
				label="Move to trash"
				onPress={run(() => trashItems([item.id]))}
			/>
		</Popover>
	);
};
