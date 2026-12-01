process.env.NODE_ENV = "test";
process.env.PORT = process.env.E2E_PORT || "4200";
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN || "http://localhost:5176";
process.env.ADMIN_TOKEN = process.env.ADMIN_TOKEN || "demo-operator-key";
process.env.MONGOMS_STARTUP_TIMEOUT = "180000";
process.env.ANALYZE_CONCURRENCY = "1";

import http from "node:http";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const mongod = await MongoMemoryServer.create();

const { connectDb } = await import("../src/db.js");
const { seedRules } = await import("../src/rules.js");
const { ensureTempDir } = await import("../src/job.service.js");
const { createApp } = await import("../src/app.js");

await connectDb(mongod.getUri("packetanalyzer_e2e"));
await seedRules();
await ensureTempDir();

const server = http.createServer(createApp());
const port = Number(process.env.PORT);
server.listen(port, () => {
  console.log(`E2E PacketAnalyzer API listening on http://localhost:${port}`);
});

const shutdown = async () => {
  server.close();
  await mongoose.disconnect().catch(() => undefined);
  await mongod.stop().catch(() => undefined);
  process.exit(0);
};

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
