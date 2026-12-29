import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 5001, not 5000: macOS AirPlay Receiver occupies port 5000
const BACKEND = "http://localhost:5001";

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [react()],
	server: {
		port: 3000,
		// The socket goes through here too, so in development the page, the API and
		// the socket share one origin, the same as in production.
		proxy: {
			"/api": { target: BACKEND },
			"/socket.io": { target: BACKEND, ws: true },
		},
	},
});
