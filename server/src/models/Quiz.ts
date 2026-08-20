import mongoose, { Document, Schema } from "mongoose";

import type { QuizStatus } from "../types.js";

export interface IQuestion {
  id: string;
  text: string;
  options: string[];
  correct: number;
  duration: number;
}

/*
 * A player is identified by playerId, which the browser
 * generates once and keeps in localStorage.
 *
 * socketId is only the current transport and changes on
 * every refresh or reconnection.
 *
 * Each player walks through the quiz at their own pace,
 * so the question index and its start time live here and
 * not on the quiz.
 */
export interface IPlayer {
  playerId: string;
  socketId: string | null;
  name: string;
  score: number;
  currentQuestion: number;
  questionStartedAt: Date | null;
  answered: boolean;
  finished: boolean;
  joinedAt: Date;
}

export interface IQuiz extends Document {
  code: string;
  title: string;
  hostId: string;
  status: QuizStatus;
  questions: IQuestion[];
  players: IPlayer[];
  createdAt: Date;
}

const QuestionSchema = new Schema<IQuestion>(
  {
    id: { type: String, required: true },
    text: { type: String, required: true },
    options: { type: [String], required: true },
    correct: { type: Number, required: true },
    duration: { type: Number, required: true },
  },
  { _id: false }
);

const PlayerSchema = new Schema<IPlayer>(
  {
    playerId: { type: String, required: true },
    socketId: { type: String, default: null },
    name: { type: String, required: true },
    score: { type: Number, default: 0 },
    currentQuestion: { type: Number, default: 0 },
    questionStartedAt: { type: Date, default: null },
    answered: { type: Boolean, default: false },
    finished: { type: Boolean, default: false },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const QuizSchema = new Schema<IQuiz>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      index: true,
    },
    title: { type: String, required: true },
    hostId: { type: String, required: true },
    status: {
      type: String,
      enum: ["lobby", "live", "finished"],
      default: "lobby",
    },
    questions: { type: [QuestionSchema], required: true },
    players: { type: [PlayerSchema], default: [] },
  },
  { timestamps: true }
);

export const Quiz = mongoose.model<IQuiz>("Quiz", QuizSchema);
