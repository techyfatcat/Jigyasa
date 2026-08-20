import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { Server } from "socket.io";

import { connectDB } from "./lib/db.js";
import {
  getQuiz,
  createQuiz,
  updateQuiz,
  addPlayer,
} from "./store.js";
import { generateQuizCode } from "./utils/generateCode.js";

import type { Question } from "./types.js";

import { Quiz } from "./models/Quiz.js";

const app = express();
const httpServer = createServer(app);

const clientUrl =
  process.env.CLIENT_URL ||
  "http://localhost:3000";

const io = new Server(httpServer, {
  cors: {
    origin: clientUrl,
    methods: ["GET", "POST"],
  },
});

app.use(
  cors({
    origin: clientUrl,
  })
);

app.use(express.json());

/**
 * One authoritative timer per quiz.
 *
 * The client only displays the timer.
 * The server decides when the question ends.
 */
const questionTimers =
  new Map<string, NodeJS.Timeout>();

/* =====================================================
   HEALTH
===================================================== */

app.get("/", (_req, res) => {
  res.json({
    message: "Jigyasa server is running",
  });
});

/* =====================================================
   CREATE QUIZ
===================================================== */

app.post(
  "/api/quizzes",
  async (req, res) => {
    try {
      const {
        title,
        questions,
        hostId,
      }: {
        title: string;
        questions: Question[];
        hostId: string;
      } = req.body;

      if (!title?.trim()) {
        return res.status(400).json({
          message: "Quiz title is required",
        });
      }

      if (
        !Array.isArray(questions) ||
        questions.length === 0
      ) {
        return res.status(400).json({
          message:
            "At least one question is required",
        });
      }

      let code = generateQuizCode();

      while (await getQuiz(code)) {
        code = generateQuizCode();
      }

      const quiz = await createQuiz({
        code,
        title: title.trim(),
        hostId,
        questions,
      });

      return res.status(201).json({
        id: quiz._id,
        code: quiz.code,
        title: quiz.title,
        status: quiz.status,
      });
    } catch (error) {
      console.error(
        "Create quiz error:",
        error
      );

      return res.status(500).json({
        message: "Failed to create quiz",
      });
    }
  }
);

/* =====================================================
   GET QUIZ
===================================================== */

app.get(
  "/api/quizzes/:code",
  async (req, res) => {
    try {
      const quiz =
        await getQuiz(req.params.code);

      if (!quiz) {
        return res.status(404).json({
          message: "Quiz not found",
        });
      }

      return res.json({
        id: quiz._id,
        code: quiz.code,
        title: quiz.title,
        status: quiz.status,
        players: quiz.players,
        currentQuestion:
          quiz.currentQuestion,
        questionStartedAt:
          quiz.questionStartedAt,
      });
    } catch (error) {
      console.error(
        "Get quiz error:",
        error
      );

      return res.status(500).json({
        message: "Failed to load quiz",
      });
    }
  }
);


function escapeRegex(
  value: string
) {
  return value.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );
}
/* =====================================================
   SOCKET.IO
===================================================== */

io.on("connection", (socket) => {
  console.log(
    `Client connected: ${socket.id}`
  );

  /* ===================================================
     HOST JOIN
  =================================================== */

  socket.on(
    "join_host",
    async ({
      code,
      hostId,
    }: {
      code: string;
      hostId: string;
    }) => {
      try {
        const quiz =
          await getQuiz(code);

        if (!quiz) {
          socket.emit(
            "error_message",
            {
              message: "Quiz not found",
            }
          );

          return;
        }

        if (quiz.hostId !== hostId) {
          socket.emit(
            "error_message",
            {
              message: "You are not the host",
            }
          );

          return;
        }

        socket.data.role = "host";
        socket.data.quizCode =
          quiz.code;
        socket.data.hostId = hostId;

        socket.join(quiz.code);

        socket.emit(
          "host_joined",
          {
            quiz: {
              code: quiz.code,
              title: quiz.title,
              status: quiz.status,
              players: quiz.players,
              currentQuestion:
                quiz.currentQuestion,
              questionStartedAt:
                quiz.questionStartedAt
                  ? new Date(
                      quiz.questionStartedAt
                    ).getTime()
                  : null,
            },
          }
        );

        if (
          quiz.status ===
          "question"
        ) {
          emitCurrentQuestionToSocket(
            socket,
            quiz
          );
        }

        if (
          quiz.status ===
          "finished"
        ) {
          socket.emit(
            "quiz_finished",
            getLeaderboard(quiz)
          );
        }

        emitPlayers(quiz);
        emitLeaderboard(quiz);
      } catch (error) {
        console.error(
          "Host join error:",
          error
        );
      }
    }
  );

  /* ===================================================
     PLAYER JOIN
  =================================================== */

    /* ===================================================
     PLAYER JOIN
  =================================================== */

  socket.on(
    "join_quiz",
    async ({
      code,
      name,
    }: {
      code: string;
      name: string;
    }) => {
      try {
        const quiz =
          await getQuiz(code);

        if (!quiz) {
          socket.emit(
            "error_message",
            {
              message:
                "Quiz not found",
            }
          );

          return;
        }

        const cleanName =
          name?.trim();

        if (!cleanName) {
          socket.emit(
            "error_message",
            {
              message:
                "Name is required",
            }
          );

          return;
        }

        const normalizedName =
          cleanName.toLowerCase();

        /*
         * A player is considered the same
         * player if either:
         *
         * 1. Their socket is already registered
         * 2. Their name already exists
         *
         * This makes join_quiz idempotent.
         */

        const existingPlayer =
          quiz.players.find(
            (player) =>
              player.socketId ===
                socket.id ||
              player.name
                .trim()
                .toLowerCase() ===
                normalizedName
          );

        if (existingPlayer) {
          /*
           * Reconnect/update the existing
           * player instead of pushing another
           * player into the array.
           */
          existingPlayer.socketId =
            socket.id;

          /*
           * Keep the original score,
           * answered state and joinedAt.
           */
          await quiz.save();

          socket.data.role =
            "player";

          socket.data.quizCode =
            quiz.code;

          socket.join(
            quiz.code
          );

          socket.emit(
            "quiz_joined",
            {
              quiz: {
                code: quiz.code,
                title: quiz.title,
                status:
                  quiz.status,
              },
            }
          );

          emitPlayers(quiz);
          emitLeaderboard(quiz);

          if (
            quiz.status ===
            "question"
          ) {
            emitCurrentQuestionToSocket(
              socket,
              quiz
            );
          }

          if (
            quiz.status ===
            "finished"
          ) {
            socket.emit(
              "quiz_finished",
              getLeaderboard(quiz)
            );
          }

          return;
        }

        /*
         * New players cannot join after
         * the quiz has started.
         */
        if (
          quiz.status !==
          "lobby"
        ) {
          socket.emit(
            "error_message",
            {
              message:
                "Quiz has already started",
            }
          );

          return;
        }

        /*
         * Atomically add the player only
         * if the name doesn't already exist.
         *
         * This prevents:
         *
         * Request A → sees no player
         * Request B → sees no player
         * A → inserts
         * B → inserts
         *
         * from creating duplicates.
         */
        const updatedQuiz =
          await Quiz.findOneAndUpdate(
            {
              code:
                quiz.code,

              status:
                "lobby",

              players: {
                $not: {
                  $elemMatch: {
                    name: {
                      $regex:
                        `^${escapeRegex(
                          cleanName
                        )}$`,
                      $options:
                        "i",
                    },
                  },
                },
              },
            },
            {
              $push: {
                players: {
                  socketId:
                    socket.id,
                  name:
                    cleanName,
                  score: 0,
                  answered:
                    false,
                  joinedAt:
                    new Date(),
                },
              },
            },
            {
              new: true,
            }
          );

        if (!updatedQuiz) {
          socket.emit(
            "error_message",
            {
              message:
                "That name is already taken",
            }
          );

          return;
        }

        socket.data.role =
          "player";

        socket.data.quizCode =
          updatedQuiz.code;

        socket.join(
          updatedQuiz.code
        );

        socket.emit(
          "quiz_joined",
          {
            quiz: {
              code:
                updatedQuiz.code,
              title:
                updatedQuiz.title,
              status:
                updatedQuiz.status,
            },
          }
        );

        emitPlayers(
          updatedQuiz
        );

        emitLeaderboard(
          updatedQuiz
        );
      } catch (error) {
        console.error(
          "Join quiz error:",
          error
        );

        socket.emit(
          "error_message",
          {
            message:
              "Unable to join quiz",
          }
        );
      }
    }
  );

  /* ===================================================
   START QUIZ
=================================================== */

socket.on(
  "start_quiz",
  async ({
    code,
  }: {
    code: string;
  }) => {
    try {
      const quiz =
        await getQuiz(code);

      if (!quiz) {
        socket.emit(
          "error_message",
          {
            message:
              "Quiz not found",
          }
        );

        return;
      }

      /*
       * Only the host can start
       * the quiz.
       */
      if (
        socket.data.role !==
          "host" ||
        socket.data.quizCode !==
          quiz.code
      ) {
        socket.emit(
          "error_message",
          {
            message:
              "Only the host can start the quiz",
          }
        );

        return;
      }

      /*
       * Quiz can only be started
       * from the lobby.
       */
      if (
        quiz.status !==
        "lobby"
      ) {
        socket.emit(
          "error_message",
          {
            message:
              "Quiz has already started",
          }
        );

        return;
      }

      /*
       * Don't start an empty quiz.
       */
      if (
        !quiz.questions ||
        quiz.questions.length === 0
      ) {
        socket.emit(
          "error_message",
          {
            message:
              "Quiz has no questions",
          }
        );

        return;
      }

      /*
       * Start from question 1.
       */
      quiz.status =
        "question";

      quiz.currentQuestion =
        0;

      quiz.questionStartedAt =
        new Date();

      /*
       * Reset player answer state.
       */
      for (const player of quiz.players) {
        player.answered =
          false;
      }

      await quiz.save();

      /*
       * Tell everyone that the
       * first question has started.
       */
      emitCurrentQuestion(
        quiz
      );

      /*
       * Send the current leaderboard.
       */
      emitLeaderboard(
        quiz
      );

      /*
       * Start the authoritative
       * server-side timer.
       */
      scheduleQuestionTimer(
        quiz.code
      );

      console.log(
        `Quiz ${quiz.code} started by host`
      );
    } catch (error) {
      console.error(
        "Start quiz error:",
        error
      );

      socket.emit(
        "error_message",
        {
          message:
            "Failed to start quiz",
        }
      );
    }
  }
);

  /* ===================================================
     GET CURRENT QUESTION
  =================================================== */

  socket.on(
    "get_current_question",
    async ({
      code,
    }: {
      code: string;
    }) => {
      try {
        const quiz =
          await getQuiz(code);

        if (!quiz) {
          return;
        }

        if (
          quiz.status ===
          "finished"
        ) {
          socket.emit(
            "quiz_finished",
            getLeaderboard(quiz)
          );

          return;
        }

        if (
          quiz.status !==
          "question"
        ) {
          return;
        }

        emitCurrentQuestionToSocket(
          socket,
          quiz
        );
      } catch (error) {
        console.error(
          "Get current question error:",
          error
        );
      }
    }
  );

  /* ===================================================
     SUBMIT ANSWER
  =================================================== */

    /* ===================================================
     SUBMIT ANSWER
  =================================================== */

  socket.on(
    "submit_answer",
    async ({
      code,
      answer,
    }: {
      code: string;
      answer: number;
    }) => {
      try {
        const quiz =
          await getQuiz(code);

        if (!quiz) {
          socket.emit(
            "error_message",
            {
              message: "Quiz not found",
            }
          );

          return;
        }

        if (
          quiz.status !==
          "question"
        ) {
          return;
        }

        if (
          socket.data.role !==
          "player"
        ) {
          return;
        }

        /*
         * Find the player belonging to
         * THIS socket only.
         */
        const player =
          quiz.players.find(
            (item) =>
              item.socketId ===
              socket.id
          );

        if (!player) {
          socket.emit(
            "error_message",
            {
              message:
                "Player session not found",
            }
          );

          return;
        }

        /*
         * Prevent answering the same
         * question twice.
         */
        if (player.answered) {
          return;
        }

        const question =
          quiz.questions[
            quiz.currentQuestion
          ];

        if (!question) {
          return;
        }

        const startedAt =
          quiz.questionStartedAt
            ? new Date(
                quiz.questionStartedAt
              ).getTime()
            : Date.now();

        const elapsedSeconds =
          Math.max(
            0,
            (Date.now() -
              startedAt) /
              1000
          );

        /*
         * If the answer arrived after
         * the timer expired, mark this
         * player as answered with zero
         * points.
         */
        if (
          elapsedSeconds >=
          question.duration
        ) {
          const updatedQuiz =
            await Quiz.findOneAndUpdate(
              {
                code:
                  quiz.code,
                "players.socketId":
                  socket.id,
                "players.answered":
                  false,
              },
              {
                $set: {
                  "players.$.answered":
                    true,
                },
              },
              {
                new: true,
              }
            );

          if (!updatedQuiz) {
            return;
          }

          const updatedPlayer =
            updatedQuiz.players.find(
              (item) =>
                item.socketId ===
                socket.id
            );

          socket.emit(
            "answer_result",
            {
              correct: false,
              points: 0,
              totalScore:
                Number(
                  updatedPlayer?.score ||
                    0
                ),
              expired: true,
            }
          );

          emitLeaderboard(
            updatedQuiz
          );

          return;
        }

        const correct =
          answer ===
          question.correct;

        let points = 0;

        if (correct) {
          /*
           * Faster correct answers
           * receive more points.
           */
          const speedRatio =
            Math.max(
              0,
              1 -
                elapsedSeconds /
                  question.duration
            );

          points =
            500 +
            Math.round(
              speedRatio * 500
            );
        }

        /*
         * IMPORTANT:
         *
         * Update ONLY this player's
         * score atomically.
         *
         * We do NOT save the entire
         * quiz document here.
         */
        const updatedQuiz =
          await Quiz.findOneAndUpdate(
            {
              code:
                quiz.code,

              "players.socketId":
                socket.id,

              "players.answered":
                false,
            },
            {
              $inc: {
                "players.$.score":
                  points,
              },

              $set: {
                "players.$.answered":
                  true,
              },
            },
            {
              new: true,
            }
          );

        if (!updatedQuiz) {
          /*
           * Another request may have
           * already submitted this
           * player's answer.
           */
          return;
        }

        /*
         * Find the updated player so
         * we can return THEIR score,
         * not anybody else's.
         */
        const updatedPlayer =
          updatedQuiz.players.find(
            (item) =>
              item.socketId ===
              socket.id
          );

        const totalScore =
          Number(
            updatedPlayer?.score ||
              0
          );

        /*
         * Send the answer result ONLY
         * to the player who answered.
         */
        socket.emit(
          "answer_result",
          {
            correct,
            points,
            totalScore,
            elapsedSeconds,
            expired: false,
          }
        );

        /*
         * Everyone can receive the
         * leaderboard, but each player
         * retains their own score.
         */
        emitLeaderboard(
          updatedQuiz
        );
      } catch (error) {
        console.error(
          "Submit answer error:",
          error
        );
      }
    }
  );
  /* ===================================================
     NEXT QUESTION
  =================================================== */

  /*
   * This event is intentionally NOT
   * used by players.
   *
   * The server timer advances everyone.
   *
   * We keep the event for backwards
   * compatibility, but only the host
   * can manually advance if the existing
   * host UI still emits it.
   */

  socket.on(
    "next_question",
    async ({
      code,
    }: {
      code: string;
    }) => {
      try {
        if (
          socket.data.role !==
          "host"
        ) {
          return;
        }

        if (
          socket.data.quizCode !==
          code.toUpperCase()
        ) {
          return;
        }

        await advanceQuestion(
          code
        );
      } catch (error) {
        console.error(
          "Next question error:",
          error
        );
      }
    }
  );

  /* ===================================================
     END QUIZ
  =================================================== */

  socket.on(
    "end_quiz",
    async ({
      code,
    }: {
      code: string;
    }) => {
      try {
        const quiz =
          await getQuiz(code);

        if (!quiz) {
          return;
        }

        if (
          socket.data.role !==
            "host" ||
          socket.data.quizCode !==
            quiz.code
        ) {
          return;
        }

        await finishQuiz(
          quiz.code
        );
      } catch (error) {
        console.error(
          "End quiz error:",
          error
        );
      }
    }
  );

  /* ===================================================
     DISCONNECT
  =================================================== */

  socket.on(
    "disconnect",
    () => {
      console.log(
        `Client disconnected: ${socket.id}`
      );

      /*
       * Do NOT remove the player.
       *
       * Their score and quiz state
       * remain in MongoDB.
       */
    }
  );
});

/* =====================================================
   QUESTION BROADCAST
===================================================== */

function emitCurrentQuestion(
  quiz: any
) {
  const question =
    quiz.questions[
      quiz.currentQuestion
    ];

  if (!question) {
    return;
  }

  const startedAt =
    quiz.questionStartedAt
      ? new Date(
          quiz.questionStartedAt
        ).getTime()
      : Date.now();

  io.to(quiz.code).emit(
    "question_started",
    {
      question: {
        id: question.id,
        text: question.text,
        options:
          question.options,

        /*
         * Do NOT send correct
         * answer to players.
         */
        duration:
          question.duration,
      },

      questionNumber:
        quiz.currentQuestion + 1,

      totalQuestions:
        quiz.questions.length,

      startedAt,

      answered: false,
    }
  );
}

/* =====================================================
   QUESTION TO ONE SOCKET
===================================================== */

function emitCurrentQuestionToSocket(
  socket: any,
  quiz: any
) {
  const question =
    quiz.questions[
      quiz.currentQuestion
    ];

  if (!question) {
    return;
  }

  const startedAt =
    quiz.questionStartedAt
      ? new Date(
          quiz.questionStartedAt
        ).getTime()
      : Date.now();


  const player =
  quiz.players.find(
    (item: any) =>
      item.socketId ===
      socket.id
  );

  socket.emit(
    "question_started",
    {
      question: {
        id: question.id,
        text: question.text,
        options:
          question.options,
        duration:
          question.duration,
      },

      questionNumber:
        quiz.currentQuestion + 1,

      totalQuestions:
        quiz.questions.length,

      startedAt,

      answered:
        player?.answered ??
        false,
    }
  );
}

/* =====================================================
   SERVER QUESTION TIMER
===================================================== */

function scheduleQuestionTimer(
  code: string
) {
  /*
   * Clear any existing timer.
   */
  const existingTimer =
    questionTimers.get(code);

  if (existingTimer) {
    clearTimeout(existingTimer);
    questionTimers.delete(code);
  }

  getQuiz(code).then(
    (quiz) => {
      if (!quiz) {
        return;
      }

      if (
        quiz.status !==
        "question"
      ) {
        return;
      }

      const question =
        quiz.questions[
          quiz.currentQuestion
        ];

      if (!question) {
        return;
      }

      const startedAt =
        quiz.questionStartedAt
          ? new Date(
              quiz.questionStartedAt
            ).getTime()
          : Date.now();

      const elapsed =
        Date.now() -
        startedAt;

      const remainingMs =
        Math.max(
          0,
          question.duration *
            1000 -
            elapsed
        );

      const timer =
        setTimeout(
          async () => {
            try {
              const latestQuiz =
                await getQuiz(code);

              if (!latestQuiz) {
                return;
              }

              if (
                latestQuiz.status !==
                "question"
              ) {
                return;
              }

              /*
               * Prevent an old timer from
               * advancing a newer question.
               */
              const latestStartedAt =
                latestQuiz
                  .questionStartedAt
                  ? new Date(
                      latestQuiz
                        .questionStartedAt
                    ).getTime()
                  : null;

              if (
                latestStartedAt !==
                startedAt
              ) {
                return;
              }

              await advanceQuestion(
                code
              );
            } catch (error) {
              console.error(
                "Question timer error:",
                error
              );
            }
          },
          remainingMs
        );

      questionTimers.set(
        code,
        timer
      );
    }
  );
}

/* =====================================================
   ADVANCE QUESTION
===================================================== */

async function advanceQuestion(
  code: string
) {
  const quiz =
    await getQuiz(code);

  if (!quiz) {
    return;
  }

  if (
    quiz.status !==
    "question"
  ) {
    return;
  }

  /*
   * Clear the old timer.
   */
  const existingTimer =
    questionTimers.get(code);

  if (existingTimer) {
    clearTimeout(existingTimer);
    questionTimers.delete(code);
  }

  /*
   * Finalize unanswered players.
   *
   * They receive zero points.
   * Their existing score stays unchanged.
   */
  for (const player of quiz.players) {
    if (!player.answered) {
      player.answered = true;
    }
  }

  /*
   * Are we on the final question?
   */
  const isLastQuestion =
    quiz.currentQuestion >=
    quiz.questions.length - 1;

  if (isLastQuestion) {
    await quiz.save();

    await finishQuiz(
      quiz.code
    );

    return;
  }

  /*
   * Move EVERYONE to the next question.
   */
  quiz.currentQuestion += 1;

  quiz.questionStartedAt =
    new Date();

  /*
   * Reset each player's answer
   * state for the new question.
   */
  for (const player of quiz.players) {
    player.answered = false;
  }

  await quiz.save();

  /*
   * Broadcast the new question
   * to everyone simultaneously.
   */
  emitCurrentQuestion(
    quiz
  );

  emitLeaderboard(quiz);

  /*
   * Start the next authoritative timer.
   */
  scheduleQuestionTimer(
    quiz.code
  );
}

/* =====================================================
   FINISH QUIZ
===================================================== */

async function finishQuiz(
  code: string
) {
  const existingTimer =
    questionTimers.get(code);

  if (existingTimer) {
    clearTimeout(existingTimer);
    questionTimers.delete(code);
  }

  const quiz =
    await getQuiz(code);

  if (!quiz) {
    return;
  }

  if (
    quiz.status ===
    "finished"
  ) {
    return;
  }

  quiz.status =
    "finished";

  /*
   * Make sure all unanswered
   * players are finalized.
   */
  for (const player of quiz.players) {
    if (!player.answered) {
      player.answered = true;
    }
  }

  await quiz.save();

  const leaderboard =
    getLeaderboard(quiz);

  /*
   * This is the ONLY event that
   * should take players to the
   * final results.
   */
  io.to(quiz.code).emit(
    "quiz_finished",
    leaderboard
  );

  emitLeaderboard(quiz);
}

/* =====================================================
   LEADERBOARD
===================================================== */

function getLeaderboard(
  quiz: any
) {
  return [...quiz.players].sort(
    (a, b) =>
      Number(b.score || 0) -
      Number(a.score || 0)
  );
}

function emitLeaderboard(
  quiz: any
) {
  io.to(quiz.code).emit(
    "leaderboard_updated",
    getLeaderboard(quiz)
  );
}

function emitPlayers(
  quiz: any
) {
  io.to(quiz.code).emit(
    "players_updated",
    quiz.players
  );
}

/* =====================================================
   START SERVER
===================================================== */

const PORT =
  Number(
    process.env.PORT
  ) || 5000;

async function startServer() {
  try {
    await connectDB();

    httpServer.listen(
      PORT,
      () => {
        console.log(
          `Jigyasa server running on port ${PORT}`
        );
      }
    );
  } catch (error) {
    console.error(
      "Failed to start server:",
      error
    );

    process.exit(1);
  }
}

startServer();