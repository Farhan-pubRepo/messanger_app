import { realpathSync } from "fs";
import { fileURLToPath } from "url";
import mongoose from "mongoose";

/**
 * Run a seed when its file is started directly with node, and do nothing when
 * it is imported, so `npm run demo` can reuse the same seeds.
 */
export const runAsScript = async (moduleUrl, seed) => {
	if (!process.argv[1] || realpathSync(process.argv[1]) !== fileURLToPath(moduleUrl)) return;

	if (!process.env.MONGO_DB_URI) {
		console.error("MONGO_DB_URI is not set — check .env");
		process.exit(1);
	}
	try {
		await mongoose.connect(process.env.MONGO_DB_URI);
		await seed();
	} catch (error) {
		console.error("Seed failed:", error.message);
		process.exitCode = 1;
	} finally {
		await mongoose.disconnect();
	}
};
