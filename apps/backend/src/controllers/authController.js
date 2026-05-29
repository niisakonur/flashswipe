const { z } = require("zod");
const { registerUser, loginUser } = require("../services/authService");

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

async function register(req, res, next) {
  try {
    const body = registerSchema.parse(req.body);
    const r = await registerUser(body);
    res.status(201).json(r);
  } catch (e) {
    if (e.name === "ZodError") return res.status(400).json({ error: "Validation failed", details: e.errors });
    next(e);
  }
}

async function login(req, res, next) {
  try {
    const body = loginSchema.parse(req.body);
    const r = await loginUser(body);
    res.json(r);
  } catch (e) {
    if (e.name === "ZodError") return res.status(400).json({ error: "Validation failed", details: e.errors });
    next(e);
  }
}

module.exports = { register, login };
