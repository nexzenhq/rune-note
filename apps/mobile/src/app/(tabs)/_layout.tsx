import { useRouter } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect } from "react";

/** Keeps the three tabs alive, so that changing between them only swaps what is on screen. */
const TabsLayout = () => {
	const router = useRouter();
	// oxlint-disable-next-line riha/no-unreasoned-state-sync -- waits for the system to be idle, so that the other tabs do not slow down the start
	useEffect(() => {
		const idle = requestIdleCallback(() => {
			router.prefetch("/search");
			router.prefetch("/favorites");
		});
		return () => cancelIdleCallback(idle);
	}, [router]);
	return (
		// Every screen brings its own tabs, as folders have them too.
		<Tabs
			tabBar={() => null}
			backBehavior="firstRoute"
			screenOptions={{ headerShown: false }}
		>
			<Tabs.Screen name="index" />
			<Tabs.Screen name="search" />
			<Tabs.Screen name="favorites" />
		</Tabs>
	);
};

export default TabsLayout;
