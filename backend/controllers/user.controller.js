import { asyncHandler } from "../middleware/errors.js";
import User from "../models/user.model.js";
import { getConversationSummaries } from "../services/chat.service.js";

export const getUsersForSidebar = asyncHandler(async (req, res) => {
	const [users, summaries] = await Promise.all([
		User.find({ _id: { $ne: req.user._id } })
			.select("fullName username profilePic isAI")
			.lean(),
		getConversationSummaries(req.user._id),
	]);

	res.status(200).json(
		users.map((user) => ({
			...user,
			...(summaries.get(String(user._id)) ?? { lastMessage: null, unreadCount: 0 }),
		}))
	);
});
