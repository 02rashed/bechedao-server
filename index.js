import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { getDb, cols, ensureIndexes, closeDb } from "./src/db.js";
import router, { stripeWebhook } from "./src/routes.js";

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

// Restrict CORS to configured frontend origins (comma-separated CLIENT_URL).
const origins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",").map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, cb) => {
    if (!origin || origins.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return cb(null, true);
    cb(new Error("CORS: origin not allowed"));
  },
  credentials: true,
  allowedHeaders: ["Content-Type", "Authorization"],
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
}));

// Stripe webhook needs the raw body; mount it before the JSON parser.
app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }), (req, res, next) => {
  req.rawBody = req.body;
  stripeWebhook(req, res).catch(next);
});

app.use(express.json({ limit: "2mb" }));
app.use("/api", router);

app.get("/", (req, res) => res.send("Bechedaw API is running"));

// Centralized error handling — never leak stack traces or internals.
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || (err.message === "CORS: origin not allowed" ? 403 : 500);
  res.status(status).json({ success: false, message: status === 500 ? "Internal server error" : err.message });
});
app.use((req, res) => res.status(404).json({ success: false, message: "Route not found" }));

async function start() {
  await getDb(); // connect before accepting traffic
  const c = await cols();
  await ensureIndexes(c);
  const server = app.listen(port, () => console.log(`Bechedaw API running on port ${port}`));
  const shutdown = async (signal) => {
    console.log(`${signal}: shutting down gracefully`);
    server.close(async () => { await closeDb(); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

start().catch((err) => { console.error("Failed to start:", err.message); process.exit(1); });
