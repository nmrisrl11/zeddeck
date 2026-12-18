import path from "node:path";
import process from "node:process";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(() => ({
	plugins: [react(), tailwindcss()],
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "./src"),
		},
	},
	build: {
		rolldownOptions: {
			output: {
				codeSplitting: {
					groups: [
						{
							name: "vendor-react",
							test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
							priority: 30,
						},
						{
							name: "vendor-radix",
							test: /[\\/]node_modules[\\/](?:radix-ui|@radix-ui|@floating-ui|aria-hidden|react-remove-scroll)[\\/]/,
							priority: 20,
						},
						{
							name: "vendor-icons",
							test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
							priority: 20,
						},
						{
							name: "vendor-qrcode",
							test: /[\\/]node_modules[\\/]qrcode[\\/]/,
							priority: 20,
						},
						{
							name: "vendor-cmdk",
							test: /[\\/]node_modules[\\/]cmdk[\\/]/,
							priority: 20,
						},
						{
							name: "feature-parental",
							test: /[\\/]src[\\/]features[\\/]parental[\\/]/,
							priority: 10,
						},
						{
							name: "feature-wifi",
							test: /[\\/]src[\\/]features[\\/]wifi[\\/]/,
							priority: 10,
						},
						{
							name: "feature-system",
							test: /[\\/]src[\\/]features[\\/]system[\\/]/,
							priority: 10,
						},
						{
							name: "feature-devices",
							test: /[\\/]src[\\/]features[\\/]devices[\\/]/,
							priority: 10,
						},
					],
				},
			},
		},
	},

	// Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
	//
	// 1. prevent Vite from obscuring rust errors
	clearScreen: false,
	// 2. tauri expects a fixed port, fail if that port is not available
	server: {
		port: 1420,
		strictPort: true,
		host: host || false,
		hmr: host
			? {
					protocol: "ws",
					host,
					port: 1421,
				}
			: undefined,
		watch: {
			// 3. tell Vite to ignore watching `src-tauri`
			ignored: ["**/src-tauri/**"],
		},
	},
}));
