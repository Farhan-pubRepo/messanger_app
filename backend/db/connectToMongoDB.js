import mongoose from "mongoose";

const RETRY_MS = 10 * 1000;

/**
 * Connect, retrying until it works. Mongoose reconnects by itself after a drop
 * but gives up if the very first attempt fails, which would leave the server
 * running with no database until someone restarted it.
 */
const connectToMongoDB = async () => {
	for (;;) {
		try {
			await mongoose.connect(process.env.MONGO_DB_URI, { serverSelectionTimeoutMS: 10000 });
			console.log("Connected to MongoDB");
			return;
		} catch (error) {
			console.log(`Error connecting to MongoDB, retrying in ${RETRY_MS / 1000}s:`, error.message);
			await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
		}
	}
};

export default connectToMongoDB;
