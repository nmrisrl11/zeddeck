/**
 * Formats a local calendar date stamp (`YYYY-MM-DD`) for deterministic export filenames.
 */
export function formatLocalDateStamp(now: Date = new Date()): string {
	const year = now.getFullYear();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

/**
 * Triggers a local browser Blob file download without any external network activity.
 * Defers `URL.revokeObjectURL` to the next task tick so WebKit/WebView2 never races
 * revoking the Blob URL before initiating the download.
 */
export function downloadLocalTextFile(filename: string, content: string, mimeType: string): void {
	if (typeof document === "undefined" || typeof URL === "undefined") {
		return;
	}
	const blob = new Blob([content], { type: mimeType });
	const objectUrl = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = objectUrl;
	link.download = filename;
	link.rel = "noopener noreferrer";
	link.style.display = "none";
	document.body.appendChild(link);
	link.click();
	link.remove();
	window.setTimeout(() => {
		URL.revokeObjectURL(objectUrl);
	}, 0);
}
