import { connect } from "./db.js";
import { createApp } from "./app.js";
import mongoose from "mongoose";
try {
  await connect();
  const app = await createApp();
  const port = Number(process.env.PORT || 3000);
  app.server.listen(port, process.env.HOST || "127.0.0.1", () =>
    console.log("Krikbuzz Live • http://localhost:" + port),
  );
  for (const sig of ["SIGINT", "SIGTERM"])
    process.once(sig, async () => {
      await app.close();
      await mongoose.disconnect();
    });
} catch (e) {
  console.error(
    "Startup failed. Check MongoDB, .env and README.",
    e.name,
    e.message.startsWith("Set JWT") ? e.message : "",
  );
  process.exit(1);
}
