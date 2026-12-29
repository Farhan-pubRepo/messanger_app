import jwt from "jsonwebtoken";

const generateTokenAndSetCookie = (userId, res) => {
	const token = jwt.sign({ userId }, process.env.JWT_SECRET, {
		expiresIn: "15d",
	});

	res.cookie("jwt", token, {
		maxAge: 15 * 24 * 60 * 60 * 1000, // MS
		httpOnly: true, // prevent XSS attacks cross-site scripting attacks
		sameSite: "strict", // CSRF attacks cross-site request forgery attacks
		secure: process.env.NODE_ENV !== "development",
	});
};

/** The user id inside a session token, or null if the token is no good. */
export const verifyToken = (token) => {
	if (!token) return null;
	try {
		return String(jwt.verify(token, process.env.JWT_SECRET).userId);
	} catch {
		return null;
	}
};

export default generateTokenAndSetCookie;
