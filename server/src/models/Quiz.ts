import mongoose, {
  Document,
  Schema,
} from "mongoose";

export interface IQuestion {
  id: string;
  text: string;
  options: string[];
  correct: number;
  duration: number;
}

export interface IPlayer {
  socketId: string;
  name: string;
  score: number;
  answered: boolean;
  joinedAt: Date;
}

export interface IQuiz extends Document {
  code: string;
  title: string;
  hostId: string;

  status:
    | "lobby"
    | "question"
    | "finished";

  currentQuestion: number;

  questionStartedAt:
    | Date
    | null;

  questions: IQuestion[];

  players: IPlayer[];

  createdAt: Date;
}

const QuestionSchema =
  new Schema<IQuestion>(
    {
      id: {
        type: String,
        required: true,
      },

      text: {
        type: String,
        required: true,
      },

      options: {
        type: [String],
        required: true,
      },

      correct: {
        type: Number,
        required: true,
      },

      duration: {
        type: Number,
        required: true,
      },
    },
    {
      _id: false,
    }
  );

const PlayerSchema =
  new Schema<IPlayer>(
    {
      socketId: {
        type: String,
        required: true,
      },

      name: {
        type: String,
        required: true,
      },

      score: {
        type: Number,
        default: 0,
      },

      answered: {
        type: Boolean,
        default: false,
      },

      joinedAt: {
        type: Date,
        default: Date.now,
      },
    },
    {
      _id: false,
    }
  );

const QuizSchema =
  new Schema<IQuiz>(
    {
      code: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        index: true,
      },

      title: {
        type: String,
        required: true,
      },

      hostId: {
        type: String,
        required: true,
      },

      status: {
        type: String,
        enum: [
          "lobby",
          "question",
          "finished",
        ],
        default: "lobby",
      },

      currentQuestion: {
        type: Number,
        default: 0,
      },

      questionStartedAt: {
        type: Date,
        default: null,
      },

      questions: {
        type: [QuestionSchema],
        required: true,
      },

      players: {
        type: [PlayerSchema],
        default: [],
      },
    },
    {
      timestamps: true,
    }
  );

export const Quiz =
  mongoose.model<IQuiz>(
    "Quiz",
    QuizSchema
  );