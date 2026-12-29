import User from "../models/user.model.js";
import { verifyToken } from "../utils/generateToken.js";
import { asyncHandler, HttpError } from "./errors.js";

const protectRoute = asyncHandler(async (req, res, next) => {
	const userId = verifyToken(req.cookies.jwt);
	const user = userId && (await User.findById(userId).select("-password"));

	// Missing, expired, tampered with, or for an account that is gone: in every
	// case the client has to log in again, so they all get the same 401.
	if (!user) throw new HttpError(401, "Please log in again");

	req.user = user;
	next();
});

export default protectRoute;
