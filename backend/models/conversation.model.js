import mongoose from "mongoose";

const conversationSchema = new mongoose.Schema(
	{
		participants: [
			{
				type: mongoose.Schema.Types.ObjectId,
				ref: "User",
			},
		],
		// Both user ids, sorted and joined. Unique, so two people who message
		// each other for the first time at the same moment still share one thread.
		key: {
			type: String,
			required: true,
			unique: true,
		},
	},
	{ timestamps: true }
);

conversationSchema.index({ participants: 1 });

export const conversationKey = (userA, userB) => [String(userA), String(userB)].sort().join(":");

const Conversation = mongoose.model("Conversation", conversationSchema);

export default Conversation;
