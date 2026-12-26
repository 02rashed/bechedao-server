
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { getDb, cols, ensureIndexes, closeDb } from "./src/db.js";
import router, { stripeWebhook } from "./src/routes.js";

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

// ==========================================
// CORS CONFIGURATION
// ==========================================

const allowedOrigins = (
  process.env.CLIENT_URL ||
  "http://localhost:3000,https://bechedao-client.vercel.app"
)
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

console.log("Allowed CORS origins:", allowedOrigins);

app.use(
  cors({
    origin: (origin, callback) => {
      console.log("Incoming request origin:", origin);

      // Allow server-to-server requests without Origin.
      if (!origin) {
        return callback(null, true);
      }

      // Allow configured frontend origins.
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      // Allow localhost development.
      if (
        /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }

      console.error("Blocked CORS origin:", origin);

      return callback(new Error("CORS: origin not allowed"));
    },

    credentials: true,

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization",
    ],
  })
);

// ==========================================
// STRIPE WEBHOOK
// Keep this BEFORE express.json()
// ==========================================

app.post(
  "/api/payments/webhook",
  express.raw({
    type: "application/json",
    limit: "1mb",
  }),
  (req, res, next) => {
    req.rawBody = req.body;
    stripeWebhook(req, res).catch(next);
  }
);

// ==========================================
// BODY PARSER
// ==========================================

app.use(
  express.json({
    limit: "2mb",
  })
);

// ==========================================
// API ROUTES
// ==========================================

app.use("/api", router);

// ==========================================
// ROOT ROUTE
// ==========================================

app.get("/", (req, res) => {
  res.status(200).send("Bechedaw API is running");
});

// ==========================================
// 404 HANDLER
// ==========================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// ==========================================
// CENTRALIZED ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {
  console.error("Server Error:", err);

  const status =
    err.status ||
    (err.message === "CORS: origin not allowed" ? 403 : 500);

  res.status(status).json({
    success: false,
    message:
      status === 500
        ? "Internal server error"
        : err.message,
  });
});

// ==========================================
// DATABASE & SERVER STARTUP
// ==========================================

async function start() {
  await getDb();

  const collections = await cols();

  await ensureIndexes(collections);

  const server = app.listen(port, () => {
    console.log(`Bechedaw API running on port ${port}`);
    console.log(`Server port: ${port}`);
  });

  // ========================================
  // GRACEFUL SHUTDOWN
  // ========================================

  const shutdown = async (signal) => {
    console.log(`${signal}: shutting down gracefully`);

    server.close(async () => {
      try {
        await closeDb();
        console.log("MongoDB connection closed");
        process.exit(0);
      } catch (error) {
        console.error("Shutdown error:", error);
        process.exit(1);
      }
    });

    setTimeout(() => {
      console.error("Shutdown timeout");
      process.exit(1);
    }, 10000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

// ==========================================
// START APPLICATION
// ==========================================

start().catch((err) => {
  console.error("Failed to start Bechedaw API:", err);
  process.exit(1);
});