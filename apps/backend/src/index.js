const http = require("http");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");

const env = require("./config/env");
const routes = require("./routes");
const errorHandler = require("./middleware/errorHandler");

const app = express();
const server = http.createServer(app);

app.use(helmet());
app.use(
  cors({
    origin: env.webOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));
if (env.nodeEnv !== "test") app.use(morgan("dev"));

app.use("/api", routes);
app.use(errorHandler);

server.listen(env.port, () => {
  console.log(`[server] listening on http://localhost:${env.port}`);
  console.log(`[server] CORS origins: ${env.webOrigin.join(", ")}`);
  if (!env.gemini.apiKey) {
    console.warn(
      "[server] GEMINI_API_KEY is not set — /api/ai/generate will return 500 until you fill in apps/backend/.env"
    );
  }
});

function shutdown(signal) {
  console.log(`[server] received ${signal}, shutting down...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
