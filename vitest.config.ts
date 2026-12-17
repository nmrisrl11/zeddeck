import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [react()],
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "./src"),
		},
	},
	test: {
		pool: "vmThreads",
		environment: "jsdom",
		setupFiles: ["./src/test/setup.ts"],
		include: ["src/**/*.test.{ts,tsx}"],
		exclude: ["e2e/**", "node_modules/**", "dist/**"],
		coverage: {
			provider: "v8",
			reporter: ["text", "html", "lcov"],
			include: ["src/**/*.{ts,tsx}"],
			exclude: [
				"src/components/ui/**",
				"src/dev/**",
				"src/main.tsx",
				"src/vite-env.d.ts",
				"src/types/**",
				"src/**/index.ts",
				"src/test/**",
				"src/**/__tests__/**",
				"src/**/*.test.{ts,tsx}",
			],
		},
	},
});
