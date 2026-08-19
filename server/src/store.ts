import { Quiz } from "./models/Quiz.js";

export async function getQuiz(
  code: string
) {
  return Quiz.findOne({
    code: code.toUpperCase(),
  });
}

export async function createQuiz(
  data: {
    code: string;
    title: string;
    hostId: string;
    questions: {
      id: string;
      text: string;
      options: string[];
      correct: number;
      duration: number;
    }[];
  }
) {
  return Quiz.create({
    code: data.code.toUpperCase(),
    title: data.title,
    hostId: data.hostId,
    questions: data.questions,
    players: [],
    status: "lobby",
    currentQuestion: 0,
    questionStartedAt: null,
  });
}

export async function updateQuiz(
  code: string,
  update: Record<string, unknown>
) {
  return Quiz.findOneAndUpdate(
    {
      code: code.toUpperCase(),
    },
    update,
    {
      new: true,
    }
  );
}

export async function addPlayer(
  code: string,
  socketId: string,
  name: string
) {
  return Quiz.findOneAndUpdate(
    {
      code: code.toUpperCase(),
    },
    {
      $push: {
        players: {
          socketId,
          name,
          score: 0,
          answered: false,
          joinedAt: new Date(),
        },
      },
    },
    {
      new: true,
    }
  );
}

export async function removePlayer(
  socketId: string
) {
  await Quiz.updateMany(
    {
      "players.socketId": socketId,
    },
    {
      $pull: {
        players: {
          socketId,
        },
      },
    }
  );
}