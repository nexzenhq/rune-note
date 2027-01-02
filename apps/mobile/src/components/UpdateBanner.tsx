import { CloseIcon } from "@/components/ui/icons";
import { View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { updateStatus } from "@/lib/update-status";
import { updateNow, useUpdateStore } from "@/services/updates";
import { attempt } from "@/stores/notice-store";

/** Offers a new version at the top of the library until it is installed or put away. */
export const UpdateBanner = () => {
	const { release, step, done, hidden } = useUpdateStore();
	if (!release || (hidden === release.version && !step)) return null;
	return (
		<View className="mx-4 mt-3 flex-row items-center gap-2 rounded-2xl bg-card py-2 pr-2 pl-4">
			<View className="flex-1">
				<AppText className="font-sans-semibold">
					Riha Notes {release.version} is out
				</AppText>
				<AppText variant="caption" tone="muted">
					{updateStatus(release, step, done)}
				</AppText>
			</View>
			<Button
				tone="primary"
				label="Update now"
				loading={step !== null}
				onPress={() => void attempt(updateNow)}
			/>
			{!step && (
				<IconButton
					icon={CloseIcon}
					label="Not now"
					onPress={() => useUpdateStore.setState({ hidden: release.version })}
				/>
			)}
		</View>
	);
};
