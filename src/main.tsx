import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";

const DevSimulator = import.meta.env.DEV ? lazy(() => import("@/dev/dev-simulator-mount")) : null;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<App />
		{import.meta.env.DEV && DevSimulator ? (
			<Suspense fallback={null}>
				<DevSimulator />
			</Suspense>
		) : null}
	</React.StrictMode>,
);
