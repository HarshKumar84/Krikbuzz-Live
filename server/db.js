import "dotenv/config";
import mongoose from "mongoose";
const { Schema, model } = mongoose;
export const User = model(
  "User",
  new Schema({
    name: String,
    email: { type: String, unique: true },
    password: String,
    role: { type: String, enum: ["fan", "admin"], default: "fan" },
  }),
);
const balls = new Schema({
  matchId: String,
  seq: Number,
  innings: Number,
  end: Boolean,
  data: Schema.Types.Mixed,
});
balls.index({ matchId: 1, seq: 1 }, { unique: true });
balls.index({ matchId: 1, end: 1, seq: -1 });
export const Ball = model("Ball", balls);
const predictions = new Schema({
  matchId: String,
  user: Schema.Types.ObjectId,
  name: String,
  innings: Number,
  over: Number,
  bucket: String,
  points: { type: Number, default: null },
});
predictions.index(
  { matchId: 1, innings: 1, over: 1, user: 1 },
  { unique: true },
);
export const Pick = model("Prediction", predictions);
const messages = new Schema({
  matchId: String,
  user: Schema.Types.ObjectId,
  name: String,
  text: String,
  created: Number,
});
messages.index({ matchId: 1, _id: -1 });
export const Chat = model("Chat", messages);
export async function connect(
  uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/krikbuzz",
) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([User, Ball, Pick, Chat].map((m) => m.init()));
}
export async function board() {
  return Pick.aggregate([
    { $match: { matchId: "demo" } },
    {
      $group: {
        _id: "$user",
        name: { $first: "$name" },
        points: { $sum: "$points" },
        played: { $sum: { $cond: [{ $ne: ["$points", null] }, 1, 0] } },
      },
    },
    { $match: { played: { $gt: 0 } } },
    { $sort: { points: -1, _id: 1 } },
    { $limit: 50 },
  ]);
}
