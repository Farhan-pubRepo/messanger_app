import express from "express";
import { getMessages, markMessagesRead, sendMessage } from "../controllers/message.controller.js";
import protectRoute from "../middleware/protectRoute.js";
import { rateLimit } from "../middleware/rateLimit.js";

const router = express.Router();

// Per user, not per address. Also caps how fast one account can run the model.
const sendLimit = rateLimit({
	windowMs: 60 * 1000,
	max: 40,
	key: (req) => String(req.user._id),
});

router.get("/:id", protectRoute, getMessages);
router.post("/send/:id", protectRoute, sendLimit, sendMessage);
router.post("/read/:id", protectRoute, markMessagesRead);

export default router;
