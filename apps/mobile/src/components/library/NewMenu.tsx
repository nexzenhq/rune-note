import {
	BoltIcon,
	CameraIcon,
	FileTextIcon,
	FolderPlusIcon,
	GalleryIcon,
	NotebookIcon,
} from "@/components/ui/icons";
import { useRouter } from "expo-router";
import { useState } from "react";

import { MenuDivider, MenuItem } from "@/components/ui/MenuItem";
import { type Anchor, Popover } from "@/components/ui/Popover";
import { PromptDialog } from "@/components/ui/PromptDialog";
import { FOLDER_COLORS } from "@/lib/design-tokens";
import type { ImportedPicture } from "@/modules/riha-ink";
import {
	importPdfDocument,
	pickPdfs,
	pickPictures,
	picturePage,
	takePhoto,
} from "@/services/files";
import { createDocument, createFolder, createQuickNote } from "@/stores/library-store";
import { attempt, notify } from "@/stores/notice-store";
import type { NoteDocument } from "@/types/library";

interface NewMenuProps {
	parentId: string | null;
	anchor: Anchor;
	onClose: () => void;
}

export const NewMenu = ({ parentId, anchor, onClose }: NewMenuProps) => {
	const router = useRouter();
	const [namingFolder, setNamingFolder] = useState(false);

	const open = (document: NoteDocument | undefined) => {
		if (document) router.push({ pathname: "/note/[id]", params: { id: document.id } });
	};
	const run = (task: () => Promise<NoteDocument | undefined>) => () => {
		onClose();
		void attempt(task).then(open);
	};
	const fromPictures = (title: string, pictures: ImportedPicture[]) =>
		pictures.length > 0
			? createDocument(title, parentId, pictures.map(picturePage))
			: undefined;

	const handlePdf = async () => {
		const uris = await pickPdfs();
		if (!uris) return undefined;
		notify(uris.length > 1 ? `Importing ${uris.length} files` : "Importing");
		const documents: NoteDocument[] = [];
		for (const uri of uris) documents.push(await importPdfDocument(uri, parentId));
		// Several files stay in the library; a single one opens right away.
		return documents.length === 1 ? documents[0] : undefined;
	};

	if (namingFolder) {
		return (
			<PromptDialog
				title="New folder"
				placeholder="Folder name"
				action="Create"
				onSubmit={(title) => createFolder(title, parentId, FOLDER_COLORS[0])}
				onClose={onClose}
			/>
		);
	}
	return (
		<Popover anchor={anchor} onClose={onClose} width={280}>
			<MenuItem
				icon={NotebookIcon}
				label="Notebook"
				detail="Choose a cover and paper"
				onPress={() => {
					onClose();
					router.push({ pathname: "/new", params: parentId ? { folder: parentId } : {} });
				}}
			/>
			<MenuItem
				icon={BoltIcon}
				label="Quick note"
				detail="Start writing straight away"
				onPress={() => {
					onClose();
					open(createQuickNote(parentId));
				}}
			/>
			<MenuItem
				icon={FolderPlusIcon}
				label="Folder"
				onPress={() => setNamingFolder(true)}
			/>
			<MenuDivider />
			<MenuItem icon={FileTextIcon} label="Import PDF" onPress={run(handlePdf)} />
			<MenuItem
				icon={GalleryIcon}
				label="Pictures"
				onPress={run(async () => fromPictures("Pictures", await pickPictures(true)))}
			/>
			<MenuItem
				icon={CameraIcon}
				label="Take a photo"
				onPress={run(async () => {
					const photo = await takePhoto();
					return photo ? fromPictures("Photo", [photo]) : undefined;
				})}
			/>
		</Popover>
	);
};
