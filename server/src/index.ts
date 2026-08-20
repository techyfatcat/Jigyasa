import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { Server, type Socket } from "socket.io";

import { connectDB } from "./lib/db.js";

import {
  clearPlayerSocket,
  createQuiz,
  finishPlayer,
  getQuiz,
  joinPlayer,
  movePlayerToQuestion,
  recordAnswer,
  setQuizStatus,
  startAllPlayers,
} from "./store.js";

import { generateQuizCode } from "./utils/generateCode.js";

import type { IPlayer, IQuiz } from "./models/Quiz.js";

import type {
  ClientToServerEvents,
  PlayerState,
  PublicPlayer,
  Question,
  ServerToClientEvents,
  SocketData,
} from "./types.js";

// ======================================================
// SELF-PACED QUIZ ENGINE
// ======================================================
//
// Every player owns their question index and their question
// start time. Nobody can move anybody else forward, and the
// quiz document holds no shared question pointer.
//
// The server is authoritative about time: the browser only
// renders the countdown, and an answer that arrives after the
// player's own duration has elapsed always scores zero.

const app = express();

const httpServer = createServer(app);

const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:3000";

const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>(httpServer, {
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"],
  },
});

type QuizSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

app.use(cors({ origin: CLIENT_URL }));

app.use(express.json());

// ======================================================
// HEALTH
// ======================================================

app.get("/", (_req, res) => {
  res.json({ message: "Jigyasa server is running" });
});

// ======================================================
// CREATE QUIZ
// ======================================================

app.post("/api/quizzes", async (req, res) => {
  try {
    const {
      title,
      questions,
      hostId,
    }: {
      title: string;
      questions: Question[];
      hostId?: string;
    } = req.body;

    if (!title?.trim()) {
      return res.status(400).json({ message: "Quiz title is required" });
    }

    if (!Array.isArray(questions) || questions.length === 0) {
      return res
        .status(400)
        .json({ message: "At least one question is required" });
    }

    for (const question of questions) {
      if (!question.text?.trim()) {
        return res.status(400).json({ message: "Every question needs text" });
      }

      if (!Array.isArray(question.options) || question.options.length !== 4) {
        return res
          .status(400)
          .json({ message: "Every question must have exactly 4 options" });
      }

      if (question.correct < 0 || question.correct > 3) {
        return res.status(400).json({ message: "Invalid correct answer" });
      }

      if (!question.duration || question.duration <= 0) {
        return res
          .status(400)
          .json({ message: "Question duration must be greater than 0" });
      }
    }

    let code = generateQuizCode();

    while (await getQuiz(code)) {
      code = generateQuizCode();
    }

    const quiz = await createQuiz({
      code,
      title: title.trim(),
      hostId: hostId || randomUUID(),
      questions,
    });

    return res.status(201).json({
      quiz: {
        id: quiz._id,
        code: quiz.code,
        title: quiz.title,
        status: quiz.status,
      },
    });
  } catch (error) {
    console.error("Create quiz error:", error);

    return res.status(500).json({ message: "Failed to create quiz" });
  }
});

// ======================================================
// GET QUIZ
// ======================================================

app.get("/api/quizzes/:code", async (req, res) => {
  try {
    const quiz = await getQuiz(req.params.code);

    if (!quiz) {
      return res.status(404).json({ message: "Quiz not found" });
    }

    return res.json({
      quiz: {
        id: quiz._id,
        code: quiz.code,
        title: quiz.title,
        status: quiz.status,
        totalQuestions: quiz.questions.length,
        players: getLeaderboard(quiz),
      },
    });
  } catch (error) {
    console.error("Get quiz error:", error);

    return res.status(500).json({ message: "Failed to load quiz" });
  }
});

// ======================================================
// SOCKET.IO
// ======================================================

io.on("connection", (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // ====================================================
  // HOST JOIN
  // ====================================================

  socket.on("join_host", async ({ code, hostId }) => {
    try {
      const quiz = await getQuiz(code);

      if (!quiz) {
        socket.emit("error_message", { message: "Quiz not found" });
        return;
      }

      if (quiz.hostId !== hostId) {
        socket.emit("error_message", { message: "You are not the host" });
        return;
      }

      socket.data.role = "host";
      socket.data.quizCode = quiz.code;
      socket.data.hostId = hostId;

      socket.join(quiz.code);

      socket.emit("host_joined", {
        quiz: {
          code: quiz.code,
          title: quiz.title,
          status: quiz.status,
          players: getLeaderboard(quiz),
        },
      });

      if (quiz.status === "finished") {
        socket.emit("quiz_finished", getLeaderboard(quiz));
      }

      emitRoster(quiz);
    } catch (error) {
      console.error("Host join error:", error);
    }
  });

  // ====================================================
  // PLAYER JOIN / RECONNECT
  // ====================================================
  //
  // A socket.id is temporary: refreshing the page or losing
  // the network creates a new one. The player is identified
  // by the playerId their browser keeps, so the same call
  // handles the first join and every reconnection, and it
  // can never insert the same player twice.

  socket.on("join_quiz", async ({ code, playerId, name }) => {
    try {
      const cleanName = name?.trim();

      if (!playerId || !cleanName) {
        socket.emit("error_message", {
          message: "Name is required",
        });

        return;
      }

      const quiz = await getQuiz(code);

      if (!quiz) {
        socket.emit("error_message", { message: "Quiz not found" });
        return;
      }

      const result = await joinPlayer(quiz.code, playerId, cleanName, socket.id);

      if (!result) {
        socket.emit("error_message", {
          message: "Quiz has already started",
        });

        return;
      }

      socket.data.role = "player";
      socket.data.quizCode = result.quiz.code;
      socket.data.playerId = playerId;

      socket.join(result.quiz.code);

      socket.emit("quiz_joined", {
        quiz: {
          code: result.quiz.code,
          title: result.quiz.title,
          status: result.quiz.status,
        },
        playerId,
        reconnected: result.reconnected,
      });

      syncPlayer(socket, result.quiz, playerId);

      emitRoster(result.quiz);
    } catch (error) {
      console.error("Join quiz error:", error);

      socket.emit("error_message", { message: "Unable to join quiz" });
    }
  });

  // ====================================================
  // STATE SYNC
  // ====================================================
  //
  // One payload restores any screen: lobby, the exact
  // question the player is on with its remaining time, or
  // the finished state.

  socket.on("get_state", async ({ code }) => {
    try {
      const playerId = socket.data.playerId;

      if (!playerId) {
        return;
      }

      const quiz = await getQuiz(code);

      if (!quiz) {
        return;
      }

      syncPlayer(socket, quiz, playerId);
    } catch (error) {
      console.error("State sync error:", error);
    }
  });

  // ====================================================
  // START QUIZ — HOST ONLY
  // ====================================================

  socket.on("start_quiz", async ({ code }) => {
    try {
      const quiz = await getQuiz(code);

      if (!quiz) {
        return;
      }

      if (socket.data.role !== "host" || socket.data.quizCode !== quiz.code) {
        return;
      }

      if (quiz.status !== "lobby") {
        return;
      }

      if (quiz.players.length === 0) {
        socket.emit("error_message", {
          message: "At least one player is required",
        });

        return;
      }

      const startedQuiz = await startAllPlayers(quiz.code, new Date());

      if (!startedQuiz) {
        return;
      }

      io.to(startedQuiz.code).emit("quiz_started");

      for (const player of startedQuiz.players) {
        emitQuestionToPlayer(startedQuiz, player);
      }

      emitRoster(startedQuiz);
    } catch (error) {
      console.error("Start quiz error:", error);
    }
  });

  // ====================================================
  // SUBMIT ANSWER
  // ====================================================

  socket.on("submit_answer", async ({ code, answer }) => {
    try {
      const context = await loadPlayerContext(socket, code);

      if (!context) {
        return;
      }

      const { quiz, player } = context;

      if (player.answered || player.finished) {
        return;
      }

      const question = quiz.questions[player.currentQuestion];

      if (!question) {
        return;
      }

      const startedAt = player.questionStartedAt
        ? player.questionStartedAt.getTime()
        : Date.now();

      const elapsedSeconds = (Date.now() - startedAt) / 1000;

      // A one second grace window absorbs network latency on an
      // answer the player sent just before their time ran out.
      const expired = elapsedSeconds > question.duration + 1;

      const correct = !expired && answer === question.correct;

      let points = 0;

      if (correct) {
        const speedRatio = Math.max(
          0,
          1 - elapsedSeconds / question.duration
        );

        points = 500 + Math.round(speedRatio * 500);
      }

      const updatedQuiz = await recordAnswer(quiz.code, player.playerId, points);

      if (!updatedQuiz) {
        return;
      }

      const updatedPlayer = findPlayer(updatedQuiz, player.playerId);

      socket.emit("answer_result", {
        correct,
        points,
        totalScore: updatedPlayer?.score ?? player.score,
        expired,
        correctOption: question.correct,
      });

      emitRoster(updatedQuiz);
    } catch (error) {
      console.error("Submit answer error:", error);
    }
  });

  // ====================================================
  // NEXT QUESTION
  // ====================================================
  //
  // Moves this player only. Their index is stored per player,
  // so a fast player can never pull anybody else forward.

  socket.on("next_question", async ({ code }) => {
    try {
      const context = await loadPlayerContext(socket, code);

      if (!context) {
        return;
      }

      const { quiz, player } = context;

      if (!player.answered || player.finished) {
        return;
      }

      const nextIndex = player.currentQuestion + 1;

      if (nextIndex > quiz.questions.length - 1) {
        return;
      }

      const updatedQuiz = await movePlayerToQuestion(
        quiz.code,
        player.playerId,
        nextIndex,
        new Date()
      );

      if (!updatedQuiz) {
        return;
      }

      const updatedPlayer = findPlayer(updatedQuiz, player.playerId);

      if (!updatedPlayer) {
        return;
      }

      emitQuestionToPlayer(updatedQuiz, updatedPlayer);
    } catch (error) {
      console.error("Next question error:", error);
    }
  });

  // ====================================================
  // PLAYER FINISHED
  // ====================================================

  socket.on("player_finished", async ({ code }) => {
    try {
      const context = await loadPlayerContext(socket, code);

      if (!context) {
        return;
      }

      const { quiz, player } = context;

      const isLastQuestion =
        player.currentQuestion >= quiz.questions.length - 1;

      if (!player.finished && (!isLastQuestion || !player.answered)) {
        return;
      }

      const updatedQuiz = await finishPlayer(quiz.code, player.playerId);

      if (!updatedQuiz) {
        return;
      }

      const updatedPlayer = findPlayer(updatedQuiz, player.playerId);

      socket.emit("player_finished", {
        score: updatedPlayer?.score ?? player.score,
      });

      emitRoster(updatedQuiz);

      // The room ends by itself once nobody is still playing.
      if (updatedQuiz.players.every((item) => item.finished)) {
        await finishQuiz(updatedQuiz.code);
      }
    } catch (error) {
      console.error("Player finished error:", error);
    }
  });

  // ====================================================
  // END QUIZ — HOST ONLY
  // ====================================================

  socket.on("end_quiz", async ({ code }) => {
    try {
      const quiz = await getQuiz(code);

      if (!quiz) {
        return;
      }

      if (socket.data.role !== "host" || socket.data.quizCode !== quiz.code) {
        return;
      }

      await finishQuiz(quiz.code);
    } catch (error) {
      console.error("End quiz error:", error);
    }
  });

  // ====================================================
  // DISCONNECT
  // ====================================================
  //
  // The player row stays in MongoDB with its score and its
  // question index. Only the transport is forgotten, so the
  // next join_quiz with the same playerId restores the exact
  // same session.

  socket.on("disconnect", async () => {
    console.log(`Client disconnected: ${socket.id}`);

    try {
      if (socket.data.role !== "player") {
        return;
      }

      await clearPlayerSocket(socket.id);

      const code = socket.data.quizCode;

      if (!code) {
        return;
      }

      const quiz = await getQuiz(code);

      if (quiz) {
        emitRoster(quiz);
      }
    } catch (error) {
      console.error("Disconnect error:", error);
    }
  });
});

// ======================================================
// HELPERS
// ======================================================

function findPlayer(quiz: IQuiz, playerId: string) {
  return quiz.players.find((player) => player.playerId === playerId);
}

/*
 * Resolves the quiz and the player behind a socket, and
 * rejects anything that is not a live player of this quiz.
 */
async function loadPlayerContext(socket: QuizSocket, code: string) {
  const playerId = socket.data.playerId;

  if (socket.data.role !== "player" || !playerId) {
    return null;
  }

  const quiz = await getQuiz(code);

  if (!quiz || quiz.status !== "live" || socket.data.quizCode !== quiz.code) {
    return null;
  }

  const player = findPlayer(quiz, playerId);

  if (!player) {
    return null;
  }

  return { quiz, player };
}

function buildPlayerState(quiz: IQuiz, player: IPlayer): PlayerState {
  const question = quiz.questions[player.currentQuestion];

  const isPlaying = quiz.status === "live" && !player.finished && !!question;

  return {
    status: quiz.status,
    code: quiz.code,
    title: quiz.title,
    playerId: player.playerId,
    score: player.score,
    finished: player.finished,
    question: isPlaying
      ? {
          id: question.id,
          text: question.text,
          options: question.options,
          duration: question.duration,
        }
      : null,
    questionNumber: player.currentQuestion + 1,
    totalQuestions: quiz.questions.length,
    startedAt: player.questionStartedAt
      ? player.questionStartedAt.getTime()
      : null,
    answered: player.answered,
  };
}

function syncPlayer(socket: QuizSocket, quiz: IQuiz, playerId: string) {
  const player = findPlayer(quiz, playerId);

  if (!player) {
    return;
  }

  socket.emit("state_sync", buildPlayerState(quiz, player));

  if (quiz.status === "finished") {
    socket.emit("quiz_finished", getLeaderboard(quiz));
  }
}

function emitQuestionToPlayer(quiz: IQuiz, player: IPlayer) {
  const question = quiz.questions[player.currentQuestion];

  if (!question || !player.socketId) {
    return;
  }

  io.to(player.socketId).emit("question_started", {
    question: {
      id: question.id,
      text: question.text,
      options: question.options,
      duration: question.duration,
    },
    questionNumber: player.currentQuestion + 1,
    totalQuestions: quiz.questions.length,
    startedAt: player.questionStartedAt
      ? player.questionStartedAt.getTime()
      : Date.now(),
    answered: player.answered,
  });
}

function getLeaderboard(quiz: IQuiz): PublicPlayer[] {
  return quiz.players
    .map((player) => ({
      playerId: player.playerId,
      name: player.name,
      score: player.score,
      finished: player.finished,
    }))
    .sort((a, b) => b.score - a.score);
}

/* Both the lobby list and the live leaderboard read the same rows. */
function emitRoster(quiz: IQuiz) {
  const leaderboard = getLeaderboard(quiz);

  io.to(quiz.code).emit("players_updated", leaderboard);
  io.to(quiz.code).emit("leaderboard_updated", leaderboard);
}

async function finishQuiz(code: string) {
  const finishedQuiz = await setQuizStatus(code, "finished");

  if (!finishedQuiz) {
    return;
  }

  io.to(finishedQuiz.code).emit("quiz_finished", getLeaderboard(finishedQuiz));
}

// ======================================================
// SERVER
// ======================================================

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  try {
    await connectDB();

    httpServer.listen(PORT, () => {
      console.log(`Jigyasa server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);

    process.exit(1);
  }
}

startServer();
