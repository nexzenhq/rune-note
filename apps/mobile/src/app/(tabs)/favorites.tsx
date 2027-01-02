import { LibraryScreen } from "@/components/library/LibraryScreen";
import { AppText } from "@/components/ui/AppText";
import { isLive } from "@/lib/library-view";
import { useLibraryStore } from "@/stores/library-store";

const FavoritesScreen = () => {
	const items = useLibraryStore((state) => state.items);
	return (
		<LibraryScreen
			tab="/favorites"
			title="Favourites"
			items={Object.values(items).filter((item) => item.starred && isLive(items, item))}
			empty={
				<AppText tone="muted" className="text-center">
					Tap a note's name and choose “Add to favourites” to keep it here.
				</AppText>
			}
		/>
	);
};

export default FavoritesScreen;
