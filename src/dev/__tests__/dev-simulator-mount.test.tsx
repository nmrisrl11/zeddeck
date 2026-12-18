import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { enterDemoSession, exitDemoSession } from "@/dev/actions/session-actions";
import DevSimulatorMount from "@/dev/dev-simulator-mount";
import { uninstallDevIpcMock } from "@/dev/ipc/mock";
import { DEV_ROUTER_INFO } from "@/dev/scenarios/session";
import { clearDemoStorage, setStorageScope } from "@/lib/storage-scope";
import { useRouterStore } from "@/stores/router-store";

describe("DevSimulatorMount live vs. demo visibility", () => {
	afterEach(() => {
		exitDemoSession();
		uninstallDevIpcMock();
		clearDemoStorage();
		setStorageScope("live");
		window.localStorage.clear();
		useRouterStore.setState({
			connection: { status: "idle" },
			dashboard: null,
			activeView: "overview",
		});
		useRouterStore.getState().rehydrateScopedState();
	});

	it("shows the DEV pill on Connect screen, toggles drawer via Ctrl+Shift+D, and switches to DEMO badge in Demo Session", () => {
		render(<DevSimulatorMount />);

		const devPill = screen.getByRole("button", { name: /Open Dev Simulator \(Ctrl\+Shift\+D\)/i });
		expect(devPill).toHaveTextContent("DEV");
		expect(devPill.className).toContain("bottom-12");
		expect(devPill.className).toContain("right-4");
		expect(devPill.className).not.toContain("top-3");

		// Open drawer via Ctrl+Shift+D
		fireEvent.keyDown(window, { key: "d", ctrlKey: true, shiftKey: true });
		expect(
			screen.getByRole("complementary", { name: "ZedDeck Dev Simulator" }),
		).toBeInTheDocument();
		expect(screen.getByText("STANDBY")).toBeInTheDocument();

		// Enter Demo Session from the drawer
		fireEvent.click(screen.getByRole("button", { name: /Enter Demo Session/i }));

		// Floating pill unmistakably switches to DEMO and drawer shows sandbox banner
		const demoPill = screen.getByRole("button", { name: /Demo Session active/i });
		expect(demoPill).toHaveTextContent("DEMO");
		expect(screen.getByText("Demo Session — Sandbox")).toBeInTheDocument();
		expect(screen.getByRole("button", { name: /^Exit Demo$/i })).toBeInTheDocument();

		// Exit Demo restores DEV standby pill and removes sandbox banner
		fireEvent.click(screen.getByRole("button", { name: /^Exit Demo$/i }));
		expect(screen.queryByText("Demo Session — Sandbox")).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /Close Dev Simulator \(Ctrl\+Shift\+D\)/i }),
		).toHaveTextContent("DEV");
	});

	it("hides the DEV pill, auto-closes an open drawer, and ignores Ctrl+Shift+D during a real live session", () => {
		render(<DevSimulatorMount />);

		// Open drawer while disconnected on Connect screen
		fireEvent.click(screen.getByRole("button", { name: /Open Dev Simulator/i }));
		expect(
			screen.getByRole("complementary", { name: "ZedDeck Dev Simulator" }),
		).toBeInTheDocument();

		// Real live login succeeds (connectionStatus === "connected" && !demoActive)
		act(() => {
			useRouterStore.setState({
				connection: { status: "connected", info: { ...DEV_ROUTER_INFO } },
			});
		});

		// Pill and drawer must completely disappear
		expect(screen.queryByRole("button", { name: /Dev Simulator|Demo Session/i })).toBeNull();
		expect(screen.queryByRole("complementary", { name: "ZedDeck Dev Simulator" })).toBeNull();

		// Ctrl+Shift+D must be completely ignored during a real live session
		fireEvent.keyDown(window, { key: "d", ctrlKey: true, shiftKey: true });
		expect(screen.queryByRole("complementary", { name: "ZedDeck Dev Simulator" })).toBeNull();

		// Also hidden during real live connecting state
		act(() => {
			useRouterStore.setState({ connection: { status: "connecting" } });
		});
		fireEvent.keyDown(window, { key: "d", ctrlKey: true, shiftKey: true });
		expect(screen.queryByRole("button", { name: /Dev Simulator|Demo Session/i })).toBeNull();
		expect(screen.queryByRole("complementary", { name: "ZedDeck Dev Simulator" })).toBeNull();

		// Returning to disconnected Connect screen restores the DEV pill (drawer remains closed)
		act(() => {
			useRouterStore.setState({ connection: { status: "idle" } });
		});
		expect(screen.getByRole("button", { name: /Open Dev Simulator/i })).toHaveTextContent("DEV");
		expect(screen.queryByRole("complementary", { name: "ZedDeck Dev Simulator" })).toBeNull();
	});

	it("keeps the unmistakable DEMO pill visible while connected inside a Demo Session", () => {
		render(<DevSimulatorMount />);

		act(() => {
			enterDemoSession();
		});

		const demoPill = screen.getByRole("button", { name: /Demo Session active/i });
		expect(demoPill).toHaveTextContent("DEMO");

		fireEvent.keyDown(window, { key: "d", ctrlKey: true, shiftKey: true });
		expect(
			screen.getByRole("complementary", { name: "ZedDeck Dev Simulator" }),
		).toBeInTheDocument();
		expect(screen.getByText("Demo Session — Sandbox")).toBeInTheDocument();

		// Consolidated 4-tab drawer structure (Session, Alerts, Telemetry, System — zero Group 2 tab)
		const tabs = screen.getAllByRole("tab");
		expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
			"Session",
			"Alerts",
			"Telemetry",
			"System",
		]);
		expect(screen.queryByRole("tab", { name: /Group 2/i })).toBeNull();
	});
});
