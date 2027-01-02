const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const count = (amount: number, unit: string) =>
	`${amount} ${unit}${amount === 1 ? "" : "s"} ago`;

/** `4 minutes ago`, or the date once it is over a week back. Hermes has no `RelativeTimeFormat`. */
export const timeAgo = (time: number, now: number) => {
	const passed = now - time;
	if (passed < MINUTE) return "Just now";
	if (passed < HOUR) return count(Math.floor(passed / MINUTE), "minute");
	if (passed < DAY) return count(Math.floor(passed / HOUR), "hour");
	if (passed < 7 * DAY) return count(Math.floor(passed / DAY), "day");
	return new Date(time).toLocaleDateString(undefined, {
		day: "numeric",
		month: "short",
		year: "numeric",
	});
};
