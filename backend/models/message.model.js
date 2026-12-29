import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
	{
		// Messages point at their conversation instead of the conversation holding
		// a list of messages, so a long history never grows one document and a page
		// of messages can be read straight from the index.
		conversationId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "Conversation",
			required: true,
		},
		senderId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "User",
			required: true,
		},
		receiverId: {
			type: mongoose.Schema.Types.ObjectId,
			ref: "User",
			required: true,
		},
		message: {
			type: String,
			required: true,
		},
		// When the receiver saw it. null means unread.
		readAt: {
			type: Date,
			default: null,
		},
		// createdAt, updatedAt
	},
	{ timestamps: true }
);

// History, newest first, one page at a time.
messageSchema.index({ conversationId: 1, _id: -1 });
// Unread counts per sender, and marking a thread as read.
messageSchema.index({ receiverId: 1, readAt: 1, senderId: 1 });

const Message = mongoose.model("Message", messageSchema);

export default Message;
