import mongoose from "mongoose";

// A reminder Aria set for a user with the set_reminder tool. The scheduler
// picks it up once remindAt has passed and sends it as a chat message.
const reminderSchema = new mongoose.Schema(
	{
		userId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "User",
			required: true,
		},
		aiUserId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "User",
			required: true,
		},
		conversationId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "Conversation",
			required: true,
		},
		text: {
			type: String,
			required: true,
			maxlength: 500,
		},
		remindAt: {
			type: Date,
			required: true,
		},
		// Set when the scheduler claims the reminder, so two server instances
		// (or two overlapping ticks) can never send it twice.
		sentAt: {
			type: Date,
			default: null,
		},
	},
	{ timestamps: true }
);

reminderSchema.index({ sentAt: 1, remindAt: 1 });

const Reminder = mongoose.model("Reminder", reminderSchema);

export default Reminder;
