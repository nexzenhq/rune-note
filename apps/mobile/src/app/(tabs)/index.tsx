import { LibraryScreen } from "@/components/library/LibraryScreen";
import { childrenOf } from "@/lib/library-view";
import { useLibraryStore } from "@/stores/library-store";

const DocumentsScreen = () => {
	const items = useLibraryStore((state) => state.items);
	return (
		<LibraryScreen
			tab="/"
			title="Documents"
			items={childrenOf(items, null)}
			folder={{ id: null }}
			empty={null}
		/>
	);
};

export default DocumentsScreen;
