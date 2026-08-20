import { Quiz, type IQuiz } from "./models/Quiz.js";

import type { Question, QuizStatus } from "./types.js";

export async function getQuiz(code: string) {
  return Quiz.findOne({ code: code.toUpperCase() });
}

export async function createQuiz(data: {
  code: string;
  title: string;
  hostId: string;
  questions: Question[];
}) {
  return Quiz.create({
    code: data.code.toUpperCase(),
    title: data.title,
    hostId: data.hostId,
    questions: data.questions,
    players: [],
    status: "lobby",
  });
}

export async function setQuizStatus(code: string, status: QuizStatus) {
  return Quiz.findOneAndUpdate(
    { code: code.toUpperCase() },
    { $set: { status } },
    { new: true }
  );
}

/*
 * Join is a single atomic operation per branch so that two
 * sockets racing for the same playerId (refresh, StrictMode,
 * reconnect) can never create two rows.
 *
 * Returns null when the player is unknown and the quiz is no
 * longer accepting new players.
 */
export async function joinPlayer(
  code: string,
  playerId: string,
  name: string,
  socketId: string
): Promise<{ quiz: IQuiz; reconnected: boolean } | null> {
  const upperCode = code.toUpperCase();

  const reconnected = await Quiz.findOneAndUpdate(
    { code: upperCode, "players.playerId": playerId },
    { $set: { "players.$.socketId": socketId, "players.$.name": name } },
    { new: true }
  );

  if (reconnected) {
    return { quiz: reconnected, reconnected: true };
  }

  const joined = await Quiz.findOneAndUpdate(
    {
      code: upperCode,
      status: "lobby",
      "players.playerId": { $ne: playerId },
    },
    {
      $push: {
        players: {
          playerId,
          socketId,
          name,
          score: 0,
          currentQuestion: 0,
          questionStartedAt: null,
          answered: false,
          finished: false,
          joinedAt: new Date(),
        },
      },
    },
    { new: true }
  );

  if (!joined) {
    return null;
  }

  return { quiz: joined, reconnected: false };
}

export async function clearPlayerSocket(socketId: string) {
  await Quiz.updateMany(
    { "players.socketId": socketId },
    { $set: { "players.$[player].socketId": null } },
    { arrayFilters: [{ "player.socketId": socketId }] }
  );
}

/* Starts every player on question 0 at the same moment. */
export async function startAllPlayers(code: string, startedAt: Date) {
  return Quiz.findOneAndUpdate(
    { code: code.toUpperCase(), status: "lobby" },
    {
      $set: {
        status: "live",
        "players.$[].currentQuestion": 0,
        "players.$[].questionStartedAt": startedAt,
        "players.$[].answered": false,
        "players.$[].finished": false,
      },
    },
    { new: true }
  );
}

/*
 * Scores are applied with $inc on a single array element, so
 * concurrent submissions from different players cannot
 * overwrite each other the way a full document save() did.
 */
export async function recordAnswer(
  code: string,
  playerId: string,
  points: number
) {
  return Quiz.findOneAndUpdate(
    { code: code.toUpperCase() },
    {
      $inc: { "players.$[player].score": points },
      $set: { "players.$[player].answered": true },
    },
    {
      new: true,
      arrayFilters: [{ "player.playerId": playerId, "player.answered": false }],
    }
  );
}

export async function movePlayerToQuestion(
  code: string,
  playerId: string,
  questionIndex: number,
  startedAt: Date
) {
  return Quiz.findOneAndUpdate(
    { code: code.toUpperCase() },
    {
      $set: {
        "players.$[player].currentQuestion": questionIndex,
        "players.$[player].questionStartedAt": startedAt,
        "players.$[player].answered": false,
      },
    },
    {
      new: true,
      arrayFilters: [
        { "player.playerId": playerId, "player.currentQuestion": { $lt: questionIndex } },
      ],
    }
  );
}

export async function finishPlayer(code: string, playerId: string) {
  return Quiz.findOneAndUpdate(
    { code: code.toUpperCase() },
    { $set: { "players.$[player].finished": true } },
    {
      new: true,
      arrayFilters: [{ "player.playerId": playerId }],
    }
  );
}
