"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  useParams,
  useRouter,
} from "next/navigation";

import { getSocket } from "@/lib/socket";
import { getPlayerId, getPlayerName } from "@/lib/player";

import type {
  AnswerResultPayload,
  PlayerState,
  PublicQuestion,
  QuestionStartedPayload,
} from "@/lib/events";

/*
 * SELF-PACED PLAYER SCREEN
 *
 * The player owns their question: nobody else can advance
 * them and the server never pushes a question they did not
 * ask for.
 *
 * There is exactly one way forward, in two explicit steps:
 *
 *   choose an option -> submit_answer -> answer_result
 *   -> next_question (or player_finished on the last one)
 *
 * The countdown below is display only. Whether an answer was
 * in time is decided by the server against the timestamp it
 * stored for this player, so a paused tab or a slow clock
 * cannot buy extra seconds.
 */

export default function QuizPage() {
  const params = useParams();
  const router = useRouter();

  const code = String(params.code).toUpperCase();

  const [question, setQuestion] =
    useState<PublicQuestion | null>(null);

  const [questionNumber, setQuestionNumber] =
    useState(0);

  const [totalQuestions, setTotalQuestions] =
    useState(0);

  const [startedAt, setStartedAt] =
    useState<number | null>(null);

  const [selected, setSelected] =
    useState<number | null>(null);

  const [answered, setAnswered] =
    useState(false);

  const [result, setResult] =
    useState<AnswerResultPayload | null>(null);

  const [timeLeft, setTimeLeft] =
    useState(0);

  const [score, setScore] =
    useState(0);

  const [busy, setBusy] =
    useState(false);

  const [loading, setLoading] =
    useState(true);

  const [connected, setConnected] =
    useState(false);

  const [error, setError] =
    useState("");

  /*
   * The question the timer has already auto-submitted, so a
   * 250ms tick can never fire the same submission twice.
   */
  const autoSubmittedFor =
    useRef<number | null>(null);

  const goToResults = useCallback(() => {
    router.replace(`/results/${code}`);
  }, [code, router]);

  // ==================================================
  // SOCKET
  // ==================================================

  useEffect(() => {
    const socket = getSocket();

    let cancelled = false;

    const applyQuestion = (
      data: QuestionStartedPayload,
    ) => {
      autoSubmittedFor.current = null;

      setQuestion(data.question);
      setQuestionNumber(data.questionNumber);
      setTotalQuestions(data.totalQuestions);
      setStartedAt(data.startedAt);
      setAnswered(data.answered);
      setSelected(null);
      setResult(null);
      setBusy(false);
      setError("");
      setLoading(false);
    };

    // ==============================================
    // QUESTION STARTED
    // ==============================================

    const onQuestion = (
      data: QuestionStartedPayload,
    ) => {
      if (cancelled) {
        return;
      }

      applyQuestion(data);
    };

    // ==============================================
    // STATE SYNC
    // ==============================================
    //
    // Sent after every join, so a refresh or a dropped
    // connection lands back on the same question with the
    // time that is genuinely left on it.

    const onStateSync = (
      state: PlayerState,
    ) => {
      if (cancelled) {
        return;
      }

      setScore(state.score);

      if (
        state.status === "finished" ||
        state.finished
      ) {
        goToResults();
        return;
      }

      if (state.status === "lobby") {
        router.replace(`/lobby/${code}`);
        return;
      }

      if (!state.question) {
        return;
      }

      applyQuestion({
        question: state.question,
        questionNumber: state.questionNumber,
        totalQuestions: state.totalQuestions,
        startedAt: state.startedAt ?? Date.now(),
        answered: state.answered,
      });
    };

    // ==============================================
    // ANSWER RESULT
    // ==============================================

    const onAnswerResult = (
      data: AnswerResultPayload,
    ) => {
      if (cancelled) {
        return;
      }

      setAnswered(true);
      setBusy(false);
      setResult(data);
      setScore(data.totalScore);
    };

    // ==============================================
    // FINISHED
    // ==============================================

    const onFinished = () => {
      if (cancelled) {
        return;
      }

      goToResults();
    };

    // ==============================================
    // ERROR
    // ==============================================

    const onError = ({
      message,
    }: {
      message: string;
    }) => {
      if (cancelled) {
        return;
      }

      console.error("Quiz socket error:", message);

      setError(message);
      setBusy(false);
    };

    // ==============================================
    // CONNECT / DISCONNECT
    // ==============================================
    //
    // Every connection gets a new socket.id, so the player
    // re-identifies with the id their browser owns. The
    // server treats that as a reconnection and never adds a
    // second row for them.

    const onConnect = () => {
      if (cancelled) {
        return;
      }

      const name = getPlayerName();

      if (!name) {
        router.replace(`/join?code=${code}`);
        return;
      }

      setConnected(true);
      setError("");

      socket.emit("join_quiz", {
        code,
        playerId: getPlayerId(),
        name,
      });
    };

    const onDisconnect = () => {
      if (cancelled) {
        return;
      }

      setConnected(false);
      setBusy(false);
      setError("Connection lost. Reconnecting...");
    };

    socket.on("question_started", onQuestion);
    socket.on("state_sync", onStateSync);
    socket.on("answer_result", onAnswerResult);
    socket.on("player_finished", onFinished);
    socket.on("quiz_finished", onFinished);
    socket.on("error_message", onError);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    if (socket.connected) {
      onConnect();
    } else {
      socket.connect();
    }

    return () => {
      cancelled = true;

      socket.off("question_started", onQuestion);
      socket.off("state_sync", onStateSync);
      socket.off("answer_result", onAnswerResult);
      socket.off("player_finished", onFinished);
      socket.off("quiz_finished", onFinished);
      socket.off("error_message", onError);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [code, goToResults, router]);

  // ==================================================
  // SUBMIT ANSWER
  // ==================================================

  const submitAnswer = useCallback(
    (answer: number) => {
      const socket = getSocket();

      if (!socket.connected) {
        setError(
          "Connection lost. Please wait for reconnection.",
        );

        return;
      }

      setBusy(true);

      socket.emit("submit_answer", {
        code,
        answer,
      });
    },
    [code],
  );

  // ==================================================
  // TIMER
  // ==================================================
  //
  // Purely a display of the server's clock. When it runs
  // out the unanswered question is submitted as -1 once,
  // and the server is what decides it expired.

  useEffect(() => {
    if (!question || startedAt === null) {
      return;
    }

    const tick = () => {
      const elapsed = Math.floor(
        (Date.now() - startedAt) / 1000,
      );

      const remaining = Math.max(
        0,
        question.duration - elapsed,
      );

      setTimeLeft(remaining);

      if (
        remaining <= 0 &&
        !answered &&
        !busy &&
        autoSubmittedFor.current !== questionNumber
      ) {
        autoSubmittedFor.current = questionNumber;

        submitAnswer(-1);
      }
    };

    tick();

    const interval = window.setInterval(tick, 250);

    return () => window.clearInterval(interval);
  }, [
    question,
    startedAt,
    answered,
    busy,
    questionNumber,
    submitAnswer,
  ]);

  // ==================================================
  // ACTIONS
  // ==================================================

  const isLastQuestion =
    totalQuestions > 0 &&
    questionNumber >= totalQuestions;

  function selectAnswer(index: number) {
    if (answered || busy || timeLeft <= 0) {
      return;
    }

    setSelected(index);
  }

  function lockAnswer() {
    if (answered || busy || selected === null) {
      return;
    }

    submitAnswer(selected);
  }

  function goNext() {
    if (!answered || busy) {
      return;
    }

    const socket = getSocket();

    setBusy(true);

    socket.emit(
      isLastQuestion ? "player_finished" : "next_question",
      { code },
    );
  }

  // ==================================================
  // LOADING
  // ==================================================

  if (loading && !question) {
    return (
      <main className="page-texture">
        <section className="center-page">
          <div className="form-card">
            <div className="form-kicker">
              Get ready
            </div>

            <h1 className="form-title">
              {connected
                ? "Loading..."
                : "Connecting..."}
            </h1>

            <p className="form-description">
              {connected
                ? "Getting your question ready."
                : "Restoring your quiz session."}
            </p>
          </div>
        </section>
      </main>
    );
  }

  // ==================================================
  // NO QUESTION
  // ==================================================

  if (!question) {
    return (
      <main className="page-texture">
        <section className="center-page">
          <div className="form-card">
            <div className="form-kicker">
              Get ready
            </div>

            <h1 className="form-title">
              {error ? "Reconnecting..." : "Waiting..."}
            </h1>

            <p className="form-description">
              {error || "Restoring your quiz."}
            </p>
          </div>
        </section>
      </main>
    );
  }

  // ==================================================
  // QUIZ UI
  // ==================================================

  return (
    <main className="page-texture">
      <section className="quiz-shell">

        {/* ==========================================
            TOP BAR
        ========================================== */}

        <div className="quiz-top">
          <div>
            <div className="progress">
              Question{" "}
              {questionNumber} /{" "}
              {totalQuestions}
            </div>

            <div
              className="score-small"
              style={{
                marginTop: 7,
              }}
            >
              {score.toLocaleString()} pts
            </div>
          </div>

          <div
            className={`timer ${
              timeLeft <= 5
                ? "timer-danger"
                : ""
            }`}
          >
            {timeLeft}
          </div>
        </div>

        {/* ==========================================
            QUESTION
        ========================================== */}

        <div className="question-card">
          <div className="question-number">
            Pick one
          </div>

          <h1 className="question-text">
            {question.text}
          </h1>

          {/* ========================================
              OPTIONS
          ======================================== */}

          <div className="options">
            {question.options.map(
              (
                option,
                index,
              ) => {
                const isSelected =
                  selected === index;

                const isCorrectOption =
                  result !== null &&
                  result.correctOption === index;

                return (
                  <button
                    key={`${question.id}-${index}`}
                    className={`option ${
                      isSelected
                        ? "selected"
                        : ""
                    } ${
                      isCorrectOption
                        ? "correct"
                        : result !== null && isSelected
                          ? "incorrect"
                          : ""
                    }`}
                    onClick={() =>
                      selectAnswer(index)
                    }
                    disabled={
                      answered ||
                      busy ||
                      timeLeft <= 0
                    }
                  >
                    <span className="option-letter">
                      {String.fromCharCode(
                        65 + index,
                      )}
                    </span>

                    <span>
                      {option}
                    </span>
                  </button>
                );
              },
            )}
          </div>

          {/* ========================================
              FEEDBACK
          ======================================== */}

          {result && (
            <div
              style={{
                marginTop: 20,
                padding: 14,
                borderRadius: 14,
                border:
                  "1px solid var(--border)",
                background:
                  result.correct
                    ? "rgba(180, 255, 60, .14)"
                    : "rgba(255, 107, 95, .10)",
              }}
            >
              <strong>
                {result.expired
                  ? "Time's up!"
                  : result.correct
                    ? "Correct! 🎉"
                    : "Not quite!"}
              </strong>

              {result.points > 0 && (
                <span
                  style={{
                    marginLeft: 8,
                  }}
                >
                  +{result.points} pts
                </span>
              )}
            </div>
          )}

          {/* ========================================
              ACTIONS
          ======================================== */}

          <div className="quiz-actions">
            <span className="score-small">
              {!connected
                ? "Reconnecting..."
                : answered
                  ? "Answer locked ✓"
                  : timeLeft <= 0
                    ? "Time's up"
                    : selected !== null
                      ? "Answer selected"
                      : "Choose an answer"}
            </span>

            {!answered ? (
              <button
                className="btn btn-primary"
                onClick={lockAnswer}
                disabled={
                  busy ||
                  selected === null ||
                  timeLeft <= 0
                }
              >
                {busy
                  ? "Checking..."
                  : "Lock answer"}
              </button>
            ) : (
              <button
                className={
                  isLastQuestion
                    ? "btn btn-dark"
                    : "btn btn-primary"
                }
                onClick={goNext}
                disabled={busy}
              >
                {busy
                  ? isLastQuestion
                    ? "Finishing..."
                    : "Loading..."
                  : isLastQuestion
                    ? "Submit quiz"
                    : "Next question →"}
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
