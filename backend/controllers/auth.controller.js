import bcrypt from "bcryptjs";
import { asyncHandler, HttpError } from "../middleware/errors.js";
import User from "../models/user.model.js";
import generateTokenAndSetCookie from "../utils/generateToken.js";
import { parseLogin, parseSignup } from "../utils/validate.js";

const DUPLICATE_KEY = 11000;

// Compared against when the username doesn't exist, so a wrong username takes
// as long as a wrong password and the timing doesn't reveal which one it was.
const UNKNOWN_USER_HASH = bcrypt.hashSync("no such user", 10);

const publicProfile = (user) => ({
	_id: user._id,
	fullName: user.fullName,
	username: user.username,
	profilePic: user.profilePic,
});

export const signup = asyncHandler(async (req, res) => {
	const { fullName, username, password, gender } = parseSignup(req.body);

	let user;
	try {
		user = await User.create({
			fullName,
			username,
			password: await bcrypt.hash(password, 10),
			gender,
			// Left empty on purpose: the client draws initials on a colour derived
			// from the name. Avoids depending on an external avatar host, which is
			// exactly what broke here — avatar.iran.liara.run started returning 502.
			profilePic: "",
		});
	} catch (error) {
		// The unique index decides, so two signups at once can't both win.
		if (error.code === DUPLICATE_KEY) throw new HttpError(400, "Username already exists");
		throw error;
	}

	generateTokenAndSetCookie(user._id, res);
	res.status(201).json(publicProfile(user));
});

export const login = asyncHandler(async (req, res) => {
	const { username, password } = parseLogin(req.body);
	const user = await User.findOne({ username });
	const isPasswordCorrect = await bcrypt.compare(password, user?.password ?? UNKNOWN_USER_HASH);

	if (!user || !isPasswordCorrect) throw new HttpError(400, "Invalid username or password");

	generateTokenAndSetCookie(user._id, res);
	res.status(200).json(publicProfile(user));
});

export const logout = (req, res) => {
	res.cookie("jwt", "", { maxAge: 0 });
	res.status(200).json({ message: "Logged out successfully" });
};
