import express from "express";
import { login, logout, signup } from "../controllers/auth.controller.js";
import { rateLimit } from "../middleware/rateLimit.js";

const router = express.Router();

// Slows down password guessing without getting in a real person's way.
const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

router.post("/signup", authLimit, signup);

router.post("/login", authLimit, login);

router.post("/logout", logout);

export default router;
