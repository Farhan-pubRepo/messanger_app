import daisyui from "daisyui";

/** @type {import('tailwindcss').Config} */
export default {
	content: ["./index.html", "./src/**/*.{js,jsx}"],
	theme: { extend: {} },
	plugins: [daisyui],
	daisyui: {
		logs: false,
		// Follows the reader's system setting. The interface stays neutral because
		// the avatars already bring plenty of colour.
		darkTheme: "dark",
		themes: [
			{
				light: {
					"color-scheme": "light",
					primary: "#1d5fd1",
					"primary-content": "#ffffff",
					neutral: "#2a3442",
					"base-100": "#ffffff",
					"base-200": "#f1f4f8",
					"base-300": "#dde3eb",
					"base-content": "#18212d",
					success: "#1a8f52",
					error: "#c2322d",
					"--rounded-btn": "0.75rem",
					"--animation-btn": "0",
				},
			},
			{
				dark: {
					"color-scheme": "dark",
					primary: "#2f6ddb",
					"primary-content": "#ffffff",
					neutral: "#2a3442",
					"base-100": "#141a22",
					"base-200": "#1e2630",
					"base-300": "#303a47",
					"base-content": "#e6ebf1",
					success: "#35b872",
					error: "#f2807a",
					"--rounded-btn": "0.75rem",
					"--animation-btn": "0",
				},
			},
		],
	},
};
