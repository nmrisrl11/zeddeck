import { useEffect, useState } from "react";

/**
 * Returns a debounced copy of `value` that updates after `delayMs` of inactivity.
 */
export function useDebouncedValue<T>(value: T, delayMs = 180): T {
	const [debouncedValue, setDebouncedValue] = useState<T>(value);

	useEffect(() => {
		const timerId = window.setTimeout(() => {
			setDebouncedValue(value);
		}, delayMs);

		return () => {
			window.clearTimeout(timerId);
		};
	}, [value, delayMs]);

	return debouncedValue;
}
