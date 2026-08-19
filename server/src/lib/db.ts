import "dotenv/config";

import mongoose from "mongoose";

const MONGODB_URI =
  process.env.MONGODB_URI;

export async function connectDB() {
  if (!MONGODB_URI) {
    throw new Error(
      "MONGODB_URI is not defined. Check server/.env"
    );
  }

  try {
    await mongoose.connect(
      MONGODB_URI
    );

    console.log(
      "MongoDB connected successfully"
    );
  } catch (error) {
    console.error(
      "MongoDB connection failed:",
      error
    );

    throw error;
  }
}