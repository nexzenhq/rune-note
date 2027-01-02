import { FolderWithFilesIcon, HomeIcon } from "@/components/ui/icons";
import { ScrollView } from "react-native";

import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { MenuItem, MenuList } from "@/components/ui/MenuItem";
import { moveItems, useLibraryStore } from "@/stores/library-store";
import type { Folder } from "@/types/library";

interface MoveDialogProps {
	ids: string[];
	onClose: () => void;
}

/** Every place the items can go. Folders being moved, and anything inside them, are left out. */
export const FolderList = ({ ids, onClose }: MoveDialogProps) => {
	const items = useLibraryStore((state) => state.items);
	const folders = Object.values(items).filter(
		(item): item is Folder => item.kind === "folder" && item.trashedAt === null,
	);
	const rows: { folder: Folder; path: string }[] = [];
	const walk = (parentId: string | null, path: string) => {
		for (const folder of folders
			.filter((inner) => inner.parentId === parentId && !ids.includes(inner.id))
			.sort((a, b) => a.title.localeCompare(b.title))) {
			rows.push({ folder, path });
			walk(folder.id, path ? `${path} / ${folder.title}` : folder.title);
		}
	};
	walk(null, "");
	const choose = (parentId: string | null) => () => {
		moveItems(ids, parentId);
		onClose();
	};
	return (
		<MenuList>
			<MenuItem icon={HomeIcon} label="Documents" onPress={choose(null)} />
			{rows.map(({ folder, path }) => (
				<MenuItem
					key={folder.id}
					icon={FolderWithFilesIcon}
					label={folder.title}
					detail={path || undefined}
					onPress={choose(folder.id)}
				/>
			))}
		</MenuList>
	);
};

export const MoveDialog = (props: MoveDialogProps) => (
	<Dialog title="Move to" onClose={props.onClose}>
		<ScrollView className="-mx-5 max-h-96">
			<FolderList {...props} />
		</ScrollView>
		<Button label="Cancel" onPress={props.onClose} />
	</Dialog>
);
