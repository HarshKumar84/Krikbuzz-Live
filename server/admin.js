import { connect, User } from "./db.js";
import mongoose from "mongoose";
if (!process.argv[2])
  throw Error("Usage: npm run admin -- registered@email.example");
await connect();
const result = await User.updateOne(
  { email: process.argv[2].trim().toLowerCase() },
  { role: "admin" },
);
console.log(
  result.matchedCount
    ? "Granted admin access. Sign in again to refresh the UI."
    : "Email not found. Register first.",
);
await mongoose.disconnect();
