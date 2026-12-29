/**
 * The whole app with no setup: an in-memory MongoDB, seeded with the demo
 * account, a few contacts and Aria. Everything is gone when it stops.
 *
 *   npm run demo         builds the client first, for local use
 *   npm run start:demo   what the public demo on Render runs
 */
import "dotenv/config";
import crypto from "crypto";
import { MongoMemoryServer } from "mongodb-memory-server";

// The smallest cache MongoDB allows, so it fits next to Node on a 512 MB host.
const mongo = await MongoMemoryServer.create({
	instance: { args: ["--wiredTigerCacheSizeGB", "0.25"] },
});

// Set before the app is imported. The database is always the throwaway one,
// even if .env points at a real one.
process.env.MONGO_DB_URI = mongo.getUri("chat");
process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
process.env.NODE_ENV ||= "development";
process.env.PORT ||= "5001";

const { default: mongoose } = await import("mongoose");
const { createDemoUser } = await import("./seeds/createDemoUser.js");
const { createAIFriend } = await import("./seeds/createAIFriend.js");

await mongoose.connect(process.env.MONGO_DB_URI);
await createDemoUser();
await createAIFriend();

await import("./server.js");
console.log(`\nOpen http://localhost:${process.env.PORT} and click "Try the demo"\n`);

for (const signal of ["SIGINT", "SIGTERM"]) {
	process.once(signal, async () => {
		await mongoose.disconnect();
		await mongo.stop();
		process.exit(0);
	});
}
