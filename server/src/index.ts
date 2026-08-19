import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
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

const app = express();

const httpServer = createServer(app);

const io = new Server(
  httpServer,
  {
    cors: {
      origin:
        process.env.CLIENT_URL ||
        "http://localhost:3000",
      methods: ["GET", "POST"],
    },
  }
);

app.use(
  cors({
    origin:
      process.env.CLIENT_URL ||
      "http://localhost:3000",
  })
);

app.use(express.json());

// ======================================================
// SERVER-AUTHORITATIVE QUESTION TIMERS
// ======================================================
//
// The browser only displays the countdown.
// The server decides when a question ends and
// automatically moves the entire quiz forward.
//
// This is important because a browser can:
// - refresh
// - disconnect
// - sleep
// - lose internet
// - have a throttled JavaScript timer
//
// The quiz state itself is stored in MongoDB.

const questionTimers =
  new Map<string, NodeJS.Timeout>();


// ======================================================
// HEALTH
// ======================================================

app.get("/", (_req, res) => {
  res.json({
    message:
      "Jigyasa server is running",
  });
});


// ======================================================
// CREATE QUIZ
// ======================================================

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
        hostId?: string;
      } = req.body;

      if (!title?.trim()) {
        return res.status(400).json({
          message:
            "Quiz title is required",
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

      // Validate questions so the timer/quiz
      // engine always has valid durations.
      for (const question of questions) {
        if (!question.text?.trim()) {
          return res.status(400).json({
            message:
              "Every question needs text",
          });
        }

        if (
          !Array.isArray(
            question.options
          ) ||
          question.options.length !== 4
        ) {
          return res.status(400).json({
            message:
              "Every question must have exactly 4 options",
          });
        }

        if (
          question.correct < 0 ||
          question.correct > 3
        ) {
          return res.status(400).json({
            message:
              "Invalid correct answer",
          });
        }

        if (
          !question.duration ||
          question.duration <= 0
        ) {
          return res.status(400).json({
            message:
              "Question duration must be greater than 0",
          });
        }
      }

      let code =
        generateQuizCode();

      while (await getQuiz(code)) {
        code =
          generateQuizCode();
      }

      const quiz =
        await createQuiz({
          code,
          title: title.trim(),
          hostId:
            hostId ||
            randomUUID(),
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
      console.error(
        "Create quiz error:",
        error
      );

      return res.status(500).json({
        message:
          "Failed to create quiz",
      });
    }
  }
);


// ======================================================
// GET QUIZ
// ======================================================

app.get(
  "/api/quizzes/:code",
  async (req, res) => {
    try {
      const quiz =
        await getQuiz(
          req.params.code
        );

      if (!quiz) {
        return res.status(404).json({
          message:
            "Quiz not found",
        });
      }

      return res.json({
        quiz: {
          id: quiz._id,
          code: quiz.code,
          title: quiz.title,
          status: quiz.status,
          players:
            quiz.players,
          currentQuestion:
            quiz.currentQuestion,
          questionStartedAt:
            quiz.questionStartedAt,
        },
      });
    } catch (error) {
      console.error(
        "Get quiz error:",
        error
      );

      return res.status(500).json({
        message:
          "Failed to load quiz",
      });
    }
  }
);


// ======================================================
// SOCKET.IO
// ======================================================

io.on(
  "connection",
  (socket) => {
    console.log(
      `Client connected: ${socket.id}`
    );


    // ==================================================
    // HOST JOIN
    // ==================================================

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
                message:
                  "Quiz not found",
              }
            );

            return;
          }

          if (
            quiz.hostId !==
            hostId
          ) {
            socket.emit(
              "error_message",
              {
                message:
                  "You are not the host",
              }
            );

            return;
          }

          socket.data.role =
            "host";

          socket.data.quizCode =
            quiz.code;

          socket.data.hostId =
            hostId;

          socket.join(
            quiz.code
          );

          socket.emit(
            "host_joined",
            {
              quiz: {
                code: quiz.code,
                title: quiz.title,
                status:
                  quiz.status,
                players:
                  quiz.players,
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

          // Restore the host's screen after
          // a refresh/reconnection.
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
              getLeaderboard(
                quiz
              )
            );
          }

          io.to(
            quiz.code
          ).emit(
            "players_updated",
            quiz.players
          );

          emitLeaderboard(
            quiz
          );
        } catch (error) {
          console.error(
            "Host join error:",
            error
          );
        }
      }
    );


    // ==================================================
    // PLAYER JOIN / RECONNECT
    // ==================================================
    //
    // A socket.id is temporary.
    // A page refresh creates a new socket.id.
    //
    // We therefore restore the player by their
    // existing quiz name and replace their socketId.
    //
    // IMPORTANT:
    // We DO NOT remove players when they disconnect.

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
            name.trim();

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

          // ==========================================
          // RECONNECT EXISTING PLAYER
          // ==========================================

          const existingPlayer =
            quiz.players.find(
              (player: any) =>
                player.name
                  .toLowerCase() ===
                cleanName.toLowerCase()
            );

          if (existingPlayer) {
            // The player keeps their score and
            // answered state. Only the temporary
            // socket connection changes.
            existingPlayer.socketId =
              socket.id;

            await saveQuizDocument(
              quiz
            );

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
                reconnected: true,
              }
            );

            // Restore the exact current question
            // and calculate remaining time from the
            // server's questionStartedAt.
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
                getLeaderboard(
                  quiz
                )
              );
            }

            io.to(
              quiz.code
            ).emit(
              "players_updated",
              quiz.players
            );

            emitLeaderboard(
              quiz
            );

            return;
          }

          // ==========================================
          // NEW PLAYER
          // ==========================================

          // New players can only enter a quiz
          // before it starts.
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

          const duplicateName =
            quiz.players.some(
              (player: any) =>
                player.name
                  .toLowerCase() ===
                cleanName.toLowerCase()
            );

          if (duplicateName) {
            socket.emit(
              "error_message",
              {
                message:
                  "That name is already taken",
              }
            );

            return;
          }

          const updatedQuiz =
            await addPlayer(
              quiz.code,
              socket.id,
              cleanName
            );

          if (!updatedQuiz) {
            socket.emit(
              "error_message",
              {
                message:
                  "Unable to join quiz",
              }
            );

            return;
          }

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
              reconnected: false,
            }
          );

          io.to(
            quiz.code
          ).emit(
            "players_updated",
            updatedQuiz.players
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


    // ==================================================
    // START QUIZ
    // ==================================================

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

          if (!quiz)
            return;

          if (
            socket.data.role !==
              "host" ||
            socket.data.quizCode !==
              quiz.code
          ) {
            return;
          }

          if (
            quiz.status !==
            "lobby"
          ) {
            return;
          }

          if (
            quiz.players.length ===
            0
          ) {
            socket.emit(
              "error_message",
              {
                message:
                  "At least one player is required",
              }
            );

            return;
          }

          const startedAt =
            new Date();

          const updatedQuiz =
            await updateQuiz(
              quiz.code,
              {
                status:
                  "question",
                currentQuestion:
                  0,
                questionStartedAt:
                  startedAt,

                // Everyone starts Q1 unanswered.
                "players.$[].answered":
                  false,
              }
            );

          if (!updatedQuiz)
            return;

          // Tell the host that the quiz has started.
          socket.emit(
            "quiz_started"
          );

          // Send the same question to everyone.
          emitCurrentQuestion(
            updatedQuiz
          );

          emitLeaderboard(
            updatedQuiz
          );

          // Server owns the countdown.
          scheduleNextQuestion(
            updatedQuiz.code
          );
        } catch (error) {
          console.error(
            "Start quiz error:",
            error
          );
        }
      }
    );


    // ==================================================
    // GET CURRENT QUESTION
    // ==================================================
    //
    // Useful when the client reconnects and explicitly
    // asks for the current state.

    socket.on(
      "get_current_question",
      async ({
        code,
      }: {
        code: string;
      }) => {
        try {
          if (
            socket.data.role !==
            "player"
          ) {
            return;
          }

          const quiz =
            await getQuiz(code);

          if (!quiz)
            return;

          if (
            quiz.status ===
            "finished"
          ) {
            socket.emit(
              "quiz_finished",
              getLeaderboard(
                quiz
              )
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
            "Current question error:",
            error
          );
        }
      }
    );


    // ==================================================
    // SUBMIT ANSWER
    // ==================================================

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

          if (!quiz)
            return;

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

          const player =
            quiz.players.find(
              (item: any) =>
                item.socketId ===
                socket.id
            );

          if (!player)
            return;

          if (
            player.answered
          ) {
            return;
          }

          const question =
            quiz.questions[
              quiz.currentQuestion
            ];

          if (!question)
            return;

          const startedAt =
            quiz.questionStartedAt
              ? new Date(
                  quiz.questionStartedAt
                ).getTime()
              : Date.now();

          const elapsedSeconds =
            (Date.now() -
              startedAt) /
            1000;

          // ==========================================
          // TIMER EXPIRED
          // ==========================================

          if (
            elapsedSeconds >=
            question.duration
          ) {
            player.answered =
              true;

            await saveQuizDocument(
              quiz
            );

            socket.emit(
              "answer_result",
              {
                correct: false,
                points: 0,
                expired: true,
              }
            );

            emitLeaderboard(
              quiz
            );

            return;
          }

          // ==========================================
          // CALCULATE SCORE
          // ==========================================

          const correct =
            answer ===
            question.correct;

          let points = 0;

          if (correct) {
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
                speedRatio *
                  500
              );
          }

          player.score =
            Number(
              player.score || 0
            ) + points;

          player.answered =
            true;

          // ==========================================
          // SAVE SCORE TO MONGODB
          // ==========================================

          await saveQuizDocument(
            quiz
          );

          // ==========================================
          // SEND RESULT
          // ==========================================

          socket.emit(
            "answer_result",
            {
              correct,
              points,
              totalScore:
                Number(
                  player.score || 0
                ),
              elapsedSeconds,
            }
          );

          // ==========================================
          // LIVE LEADERBOARD
          // ==========================================

          const latestQuiz =
            await getQuiz(code);

          if (latestQuiz) {
            emitLeaderboard(
              latestQuiz
            );
          }
        } catch (error) {
          console.error(
            "Submit answer error:",
            error
          );
        }
      }
    );


    // ==================================================
    // NEXT QUESTION
    // ==================================================
    //
    // The server timer is now authoritative.
    //
    // This event is kept only as a safe manual fallback
    // for older clients that may still emit next_question.
    //
    // Only the HOST can manually advance it.
    // The normal flow does NOT need this event.

    // ==================================================
// NEXT QUESTION
// ==================================================
//
// Players can manually move to the next question
// after answering.
//
// The server timer also calls advanceQuestion()
// automatically when time expires.
//

socket.on(
  "next_question",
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

      // Must belong to this quiz.
      if (
        socket.data.quizCode !==
        quiz.code
      ) {
        return;
      }

      // Only players can use Next.
      // Host uses only End Quiz.
      if (
        socket.data.role !==
        "player"
      ) {
        return;
      }

      if (
        quiz.status !==
        "question"
      ) {
        return;
      }

      // Make sure this player actually
      // exists in the current quiz.
      const player =
        quiz.players.find(
          (item: any) =>
            item.socketId ===
            socket.id
        );

      if (!player) {
        return;
      }

      // Player must have answered before
      // manually moving forward.
      //
      // If the timer expired, the server's
      // automatic timer handles advancement.
      if (!player.answered) {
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


    // ==================================================
    // END QUIZ — HOST ONLY
    // ==================================================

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

          if (!quiz)
            return;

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


    // ==================================================
    // DISCONNECT
    // ==================================================
    //
    // IMPORTANT:
    // NEVER remove the player here.
    //
    // Refreshing a page creates a new socket.
    // A temporary internet disconnect also creates
    // a new socket after reconnection.
    //
    // The player remains in MongoDB and can reconnect
    // using the same quiz name.

    socket.on(
      "disconnect",
      () => {
        console.log(
          `Client disconnected: ${socket.id}`
        );

        // Do not remove the host.
        // Do not remove the player.
        //
        // Their DB record remains intact.
        // The next join_quiz/join_host call restores
        // the new socket connection.
      }
    );
  }
);


// ======================================================
// HELPERS
// ======================================================


// ------------------------------------------------------
// SEND CURRENT QUESTION TO EVERYONE
// ------------------------------------------------------

function emitCurrentQuestion(
  quiz: any
) {
  const question =
    quiz.questions[
      quiz.currentQuestion
    ];

  if (!question)
    return;

  const startedAt =
    quiz.questionStartedAt
      ? new Date(
          quiz.questionStartedAt
        ).getTime()
      : Date.now();

  io.to(
    quiz.code
  ).emit(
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
        quiz.currentQuestion +
        1,

      totalQuestions:
        quiz.questions.length,

      startedAt,

      // Useful for a reconnecting/newer client.
      answered: false,
    }
  );
}


// ------------------------------------------------------
// SEND CURRENT QUESTION TO ONE SOCKET
// ------------------------------------------------------

function emitCurrentQuestionToSocket(
  socket: any,
  quiz: any
) {
  const question =
    quiz.questions[
      quiz.currentQuestion
    ];

  if (!question)
    return;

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
        quiz.currentQuestion +
        1,

      totalQuestions:
        quiz.questions.length,

      startedAt,

      answered:
        player?.answered ??
        false,
    }
  );
}


// ------------------------------------------------------
// SERVER-AUTHORITATIVE TIMER
// ------------------------------------------------------

function scheduleNextQuestion(
  code: string
) {
  const oldTimer =
    questionTimers.get(code);

  if (oldTimer) {
    clearTimeout(oldTimer);
  }

  getQuiz(code).then(
    (quiz) => {
      if (!quiz)
        return;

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

      if (!question)
        return;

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
                await getQuiz(
                  code
                );

              if (!latestQuiz)
                return;

              if (
                latestQuiz.status !==
                "question"
              ) {
                return;
              }

              // If the question changed while this
              // timer was pending, this timer is stale.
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
                "Automatic question advance error:",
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


// ------------------------------------------------------
// ADVANCE QUIZ TO NEXT QUESTION
// ------------------------------------------------------

async function advanceQuestion(
  code: string
) {
  const quiz =
    await getQuiz(code);

  if (!quiz)
    return;

  if (
    quiz.status !==
    "question"
  ) {
    return;
  }

  // Clear the timer that triggered this
  // transition before scheduling the next one.
  const oldTimer =
    questionTimers.get(code);

  if (oldTimer) {
    clearTimeout(oldTimer);
    questionTimers.delete(code);
  }

  // ----------------------------------------------------
  // LAST QUESTION
  // ----------------------------------------------------

  if (
    quiz.currentQuestion >=
    quiz.questions.length - 1
  ) {
    await finishQuiz(
      quiz.code
    );

    return;
  }

  // ----------------------------------------------------
  // NEXT QUESTION
  // ----------------------------------------------------

  const nextIndex =
    quiz.currentQuestion +
    1;

  const startedAt =
    new Date();

  const updatedQuiz =
    await updateQuiz(
      quiz.code,
      {
        currentQuestion:
          nextIndex,

        questionStartedAt:
          startedAt,

        "players.$[].answered":
          false,
      }
    );

  if (!updatedQuiz)
    return;

  // Everyone connected receives the same question.
  // Reconnecting users will receive this same question
  // when they call join_quiz again.
  emitCurrentQuestion(
    updatedQuiz
  );

  emitLeaderboard(
    updatedQuiz
  );

  // Start the server timer for this question.
  scheduleNextQuestion(
    updatedQuiz.code
  );
}


// ------------------------------------------------------
// FINISH QUIZ
// ------------------------------------------------------

async function finishQuiz(
  code: string
) {
  const timer =
    questionTimers.get(code);

  if (timer) {
    clearTimeout(timer);

    questionTimers.delete(code);
  }

  const finishedQuiz =
    await updateQuiz(
      code,
      {
        status:
          "finished",
      }
    );

  if (!finishedQuiz)
    return;

  const leaderboard =
    getLeaderboard(
      finishedQuiz
    );

  io.to(
    finishedQuiz.code
  ).emit(
    "quiz_finished",
    leaderboard
  );
}


// ------------------------------------------------------
// LEADERBOARD
// ------------------------------------------------------

function getLeaderboard(
  quiz: any
) {
  return [
    ...quiz.players,
  ].sort(
    (a: any, b: any) =>
      Number(b.score || 0) -
      Number(a.score || 0)
  );
}


function emitLeaderboard(
  quiz: any
) {
  io.to(
    quiz.code
  ).emit(
    "leaderboard_updated",
    getLeaderboard(
      quiz
    )
  );
}


// ------------------------------------------------------
// SAVE MONGOOSE QUIZ DOCUMENT
// ------------------------------------------------------

/*
 * getQuiz() in the Mongo version returns
 * the quiz document, so save() persists
 * player score/answered/socketId changes.
 *
 * The fallback keeps this compatible if
 * getQuiz() returns a plain object.
 */

async function saveQuizDocument(
  quiz: any
) {
  if (
    typeof quiz.save ===
    "function"
  ) {
    await quiz.save();

    return;
  }

  await updateQuiz(
    quiz.code,
    {
      players:
        quiz.players,
    }
  );
}


// ======================================================
// SERVER
// ======================================================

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
          `Jigyasa server running on http://localhost:${PORT}`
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