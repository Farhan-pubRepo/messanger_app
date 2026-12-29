// Must stay first: other modules read process.env while they are being imported.
import "dotenv/config";

import { server } from "./app.js";
import connectToMongoDB from "./db/connectToMongoDB.js";
import { startReminderScheduler } from "./services/reminder.scheduler.js";

const PORT = process.env.PORT || 5000;

server.listen(PORT, async () => {
	console.log(`Server Running on port ${PORT}`);
	await connectToMongoDB();
	startReminderScheduler();
});
