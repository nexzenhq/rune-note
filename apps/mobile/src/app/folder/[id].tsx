import { Redirect, useLocalSearchParams } from "expo-router";

import { LibraryScreen } from "@/components/library/LibraryScreen";
import { childrenOf } from "@/lib/library-view";
import { useLibraryStore } from "@/stores/library-store";

const FolderScreen = () => {
	const { id } = useLocalSearchParams<{ id: string }>();
	const items = useLibraryStore((state) => state.items);
	const folder = items[id];
	if (!folder) return <Redirect href="/" />;
	return (
		<LibraryScreen
			tab="/"
			title={folder.title}
			items={childrenOf(items, id)}
			folder={{ id }}
			showBack
			empty={null}
		/>
	);
};

export default FolderScreen;
