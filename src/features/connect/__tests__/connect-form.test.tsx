import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ConnectForm } from "@/features/connect/connect-form";
import { SavedProfileBanner } from "@/features/connect/saved-profile-banner";
import type { SavedRouterProfile } from "@/types/router";

describe("ConnectForm Advanced Login Portal Path", () => {
	it("keeps Advanced collapsed by default, validates loginPath live, and submits normalized path", () => {
		const onSubmit = vi.fn();
		const onFieldEdit = vi.fn();

		render(
			<ConnectForm
				isConnecting={false}
				disabled={false}
				onFieldEdit={onFieldEdit}
				onSubmit={onSubmit}
			/>,
		);

		const advancedToggle = screen.getByRole("button", { name: /advanced/i });
		expect(advancedToggle).toHaveAttribute("aria-expanded", "false");
		expect(screen.queryByLabelText(/login portal path/i)).not.toBeInTheDocument();

		// Expand Advanced section
		fireEvent.click(advancedToggle);
		expect(advancedToggle).toHaveAttribute("aria-expanded", "true");

		const pathInput = screen.getByLabelText(/login portal path/i);
		expect(pathInput).toHaveAttribute("maxLength", "64");

		// Invalid path without leading slash shows immediate validation error and blocks submit
		fireEvent.change(screen.getByLabelText(/^password$/i), {
			target: { value: "SecretPass123!" },
		});
		fireEvent.change(pathInput, { target: { value: "PLDTadminLogin" } });
		expect(screen.getByRole("alert")).toHaveTextContent(/must start with '\/'/i);

		fireEvent.click(screen.getByRole("button", { name: /sign in to router/i }));
		expect(onSubmit).not.toHaveBeenCalled();

		// Valid path with trailing slash clears error and submits normalized path
		fireEvent.change(pathInput, { target: { value: "/PLDTadminLogin/" } });
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: /sign in to router/i }));
		expect(onSubmit).toHaveBeenCalledWith({
			gateway: "https://192.168.1.1",
			username: "admin",
			password: "SecretPass123!",
			save: false,
			loginPath: "/PLDTadminLogin",
		});
	});

	it("shows custom loginPath badge when collapsed with a defaultLoginPath", () => {
		render(
			<ConnectForm
				defaultLoginPath="/fh"
				isConnecting={false}
				disabled={false}
				onFieldEdit={vi.fn()}
				onSubmit={vi.fn()}
			/>,
		);

		expect(screen.getByRole("button", { name: /advanced/i })).toHaveTextContent("/fh");
	});
});

describe("SavedProfileBanner loginPath metadata", () => {
	const baseProfile: SavedRouterProfile = {
		id: "prof-1",
		name: "Home Fiber",
		gatewayUrl: "https://192.168.1.1",
		username: "adminpldt",
		hasSavedPassword: true,
		lastConnectedAt: 1_700_000_000,
		loginPath: "/PLDTadminLogin",
		adapterId: "zte_lua_v9",
	};

	it("renders subtle loginPath metadata on single-profile and multi-profile cards when set", () => {
		const { rerender } = render(
			<SavedProfileBanner
				profiles={[baseProfile]}
				activeProfileId="prof-1"
				connectingProfileId={null}
				forgettingProfileId={null}
				disabled={false}
				onConnectProfile={vi.fn()}
				onForgetProfile={vi.fn()}
			/>,
		);

		expect(screen.getByText("/PLDTadminLogin")).toBeInTheDocument();

		rerender(
			<SavedProfileBanner
				profiles={[
					baseProfile,
					{
						id: "prof-2",
						name: "Office ONT",
						gatewayUrl: "http://192.168.100.1",
						username: "admin",
						hasSavedPassword: true,
						lastConnectedAt: null,
						loginPath: "/fh",
					},
				]}
				activeProfileId="prof-1"
				connectingProfileId={null}
				forgettingProfileId={null}
				disabled={false}
				onConnectProfile={vi.fn()}
				onForgetProfile={vi.fn()}
			/>,
		);

		expect(screen.getByText("/PLDTadminLogin")).toBeInTheDocument();
		expect(screen.getByText("/fh")).toBeInTheDocument();
	});
});
