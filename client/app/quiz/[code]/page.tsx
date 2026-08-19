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

type Question = {
  id: string;
  text: string;
  options: string[];
  duration: number;
};

type AnswerResult = {
  correct: boolean;
  points: number;
  totalScore?: number;
  expired?: boolean;
};

export default function QuizPage() {
  const params = useParams();
  const router = useRouter();

  const code = String(params.code).toUpperCase();

  const [question, setQuestion] =
    useState<Question | null>(null);

  const [questionNumber, setQuestionNumber] =
    useState(0);

  const [totalQuestions, setTotalQuestions] =
    useState(0);

  const [selected, setSelected] =
    useState<number | null>(null);

  const [timeLeft, setTimeLeft] =
    useState(0);

  const [score, setScore] =
    useState(0);

  const [answerSubmitted, setAnswerSubmitted] =
    useState(false);

  const [correct, setCorrect] =
    useState<boolean | null>(null);

  const [pointsEarned, setPointsEarned] =
    useState(0);

  const [expired, setExpired] =
    useState(false);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [submitting, setSubmitting] =
    useState(false);

  /*
   * Server timestamp for the current question.
   */
  const questionStartedAt =
    useRef<number | null>(null);

  /*
   * Prevent the timer from submitting
   * the same question multiple times.
   */
  const timerTriggered =
    useRef(false);

  /*
   * Prevent multiple next/finish requests.
   */
  const movingNext =
    useRef(false);

  /*
   * Whether the player is reconnecting.
   */
  const reconnecting =
    useRef(false);

  // ==================================================
  // REJOIN CURRENT QUIZ
  // ==================================================

  const rejoinQuiz = useCallback(() => {
    const socket = getSocket();

    const playerName =
      localStorage.getItem(
        "jigyasa_player_name",
      );

    if (!playerName) {
      router.replace(
        `/join?code=${code}`,
      );

      return;
    }

    socket.emit(
      "join_quiz",
      {
        code,
        name: playerName,
      },
    );
  }, [code, router]);

  // ==================================================
  // REQUEST CURRENT QUESTION
  // ==================================================

  const requestCurrentQuestion =
    useCallback(() => {
      const socket = getSocket();

      socket.emit(
        "get_current_question",
        {
          code,
        },
      );
    }, [code]);

  // ==================================================
  // SOCKET EVENTS
  // ==================================================

  useEffect(() => {
    const socket = getSocket();

    let cancelled = false;

    // ==============================================
    // QUESTION STARTED
    // ==============================================

    const onQuestion = (
      data: {
        question: Question;
        questionNumber: number;
        totalQuestions: number;
        startedAt: number;
      },
    ) => {
      if (cancelled) {
        return;
      }

      questionStartedAt.current =
        data.startedAt;

      timerTriggered.current =
        false;

      movingNext.current =
        false;

      reconnecting.current =
        false;

      setQuestion(
        data.question,
      );

      setQuestionNumber(
        data.questionNumber,
      );

      setTotalQuestions(
        data.totalQuestions,
      );

      setSelected(null);

      setAnswerSubmitted(
        false,
      );

      setCorrect(null);

      setPointsEarned(0);

      setExpired(false);

      setSubmitting(false);

      setError("");

      /*
       * Calculate remaining time using
       * the server timestamp.
       */
      const elapsed =
        Math.floor(
          (Date.now() -
            data.startedAt) /
            1000,
        );

      const remaining =
        Math.max(
          0,
          data.question.duration -
            elapsed,
        );

      setTimeLeft(
        remaining,
      );

      setLoading(false);
    };

    // ==============================================
    // ANSWER RESULT
    // ==============================================

    const onAnswerResult = (
      data: AnswerResult,
    ) => {
      if (cancelled) {
        return;
      }

      setAnswerSubmitted(
        true,
      );

      setSubmitting(
        false,
      );

      setCorrect(
        data.correct,
      );

      setPointsEarned(
        data.points,
      );

      /*
       * Always prefer the score calculated
       * by the server.
       */
      if (
        typeof data.totalScore ===
        "number"
      ) {
        setScore(
          data.totalScore,
        );
      } else {
        setScore(
          (current) =>
            current +
            data.points,
        );
      }

      if (data.expired) {
        setExpired(true);
        setTimeLeft(0);
      }

      /*
       * IMPORTANT:
       *
       * If the user pressed Next before
       * answer_result arrived, continue
       * directly from here.
       *
       * We intentionally do NOT use another
       * useEffect for this transition.
       */
      if (movingNext.current) {
        const isLastQuestion =
          questionNumber >=
          totalQuestions;

        window.setTimeout(() => {
          if (cancelled) {
            return;
          }

          if (isLastQuestion) {
            socket.emit(
              "player_finished",
              {
                code,
              },
            );

            movingNext.current =
              false;

            return;
          }

          socket.emit(
            "next_question",
            {
              code,
            },
          );
        }, 350);
      }
    };

    // ==============================================
    // PLAYER FINISHED
    // ==============================================

    const onPlayerFinished = () => {
      if (cancelled) {
        return;
      }

      movingNext.current =
        false;

      router.replace(
        `/results/${code}`,
      );
    };

    // ==============================================
    // QUIZ FINISHED BY HOST
    // ==============================================

    const onFinished = () => {
      if (cancelled) {
        return;
      }

      movingNext.current =
        false;

      router.replace(
        `/results/${code}`,
      );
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

      console.error(
        "Quiz socket error:",
        message,
      );

      setError(message);

      setSubmitting(false);

      movingNext.current =
        false;
    };

    // ==============================================
    // CONNECT
    // ==============================================

    const onConnect = () => {
      if (cancelled) {
        return;
      }

      reconnecting.current =
        false;

      /*
       * Every connection can have a
       * different socket.id.
       *
       * Therefore re-identify the player.
       */
      rejoinQuiz();
    };

    // ==============================================
    // DISCONNECT
    // ==============================================

    const onDisconnect = () => {
      if (cancelled) {
        return;
      }

      reconnecting.current =
        true;

      setError(
        "Connection lost. Reconnecting...",
      );
    };

    socket.on(
      "question_started",
      onQuestion,
    );

    socket.on(
      "answer_result",
      onAnswerResult,
    );

    socket.on(
      "player_finished",
      onPlayerFinished,
    );

    socket.on(
      "quiz_finished",
      onFinished,
    );

    socket.on(
      "error_message",
      onError,
    );

    socket.on(
      "connect",
      onConnect,
    );

    socket.on(
      "disconnect",
      onDisconnect,
    );

    // ==============================================
    // INITIAL CONNECTION
    // ==============================================

    if (!socket.connected) {
      socket.connect();
    } else {
      /*
       * Socket is already connected.
       * Still rejoin because this page may
       * have been opened after the lobby.
       */
      rejoinQuiz();
    }

    return () => {
      cancelled = true;

      socket.off(
        "question_started",
        onQuestion,
      );

      socket.off(
        "answer_result",
        onAnswerResult,
      );

      socket.off(
        "player_finished",
        onPlayerFinished,
      );

      socket.off(
        "quiz_finished",
        onFinished,
      );

      socket.off(
        "error_message",
        onError,
      );

      socket.off(
        "connect",
        onConnect,
      );

      socket.off(
        "disconnect",
        onDisconnect,
      );
    };
  }, [
    code,
    rejoinQuiz,
    router,
    questionNumber,
    totalQuestions,
  ]);

  // ==================================================
  // TIMER
  // ==================================================

  useEffect(() => {
    if (!question) {
      return;
    }

    /*
     * Use an interval only to DISPLAY
     * the remaining server time.
     */
    const interval =
      window.setInterval(() => {
        if (
          questionStartedAt.current ===
          null
        ) {
          return;
        }

        const elapsed =
          Math.floor(
            (Date.now() -
              questionStartedAt.current) /
              1000,
          );

        const remaining =
          Math.max(
            0,
            question.duration -
              elapsed,
          );

        setTimeLeft(
          remaining,
        );

        /*
         * TIMER EXPIRED
         *
         * Ask the server to submit
         * an expired answer.
         */
        if (
          remaining <= 0 &&
          !timerTriggered.current &&
          !answerSubmitted &&
          !submitting
        ) {
          timerTriggered.current =
            true;

          submitAnswer(true);
        }
      }, 250);

    return () =>
      window.clearInterval(
        interval,
      );
  }, [
    question,
    answerSubmitted,
    submitting,
  ]);

  // ==================================================
  // SELECT ANSWER
  // ==================================================

  function selectAnswer(
    index: number,
  ) {
    /*
     * Selecting an answer does NOT
     * submit it.
     *
     * User can change:
     *
     * A → B → C → D
     *
     * until Next is pressed.
     */
    if (
      answerSubmitted ||
      submitting ||
      movingNext.current ||
      timeLeft <= 0
    ) {
      return;
    }

    setSelected(index);
  }

  // ==================================================
  // SUBMIT CURRENT ANSWER
  // ==================================================

  function submitAnswer(
    automatic = false,
  ) {
    if (
      submitting ||
      answerSubmitted
    ) {
      return;
    }

    const socket = getSocket();

    /*
     * Make sure the player is identified.
     */
    if (!socket.connected) {
      setError(
        "Connection lost. Please wait for reconnection.",
      );

      return;
    }

    setSubmitting(true);

    /*
     * -1 means:
     *
     * no answer / timer expired
     */
    socket.emit(
      "submit_answer",
      {
        code,
        answer:
          selected ?? -1,
      },
    );

    /*
     * Automatic submission means the
     * timer expired.
     *
     * After answer_result arrives,
     * the player will automatically
     * move forward.
     */
    if (automatic) {
      movingNext.current =
        true;
    }
  }

  // ==================================================
  // NEXT QUESTION
  // ==================================================

  function nextQuestion() {
    /*
     * Don't allow Next without an answer
     * while the timer is still running.
     *
     * When the timer has expired,
     * -1 is submitted automatically.
     */
    if (
      selected === null &&
      timeLeft > 0
    ) {
      return;
    }

    /*
     * Prevent duplicate requests.
     */
    if (
      submitting ||
      movingNext.current
    ) {
      return;
    }

    movingNext.current =
      true;

    /*
     * If the answer has not been submitted,
     * submit it first.
     *
     * onAnswerResult() will then request
     * the next question.
     */
    if (!answerSubmitted) {
      submitAnswer();
      return;
    }

    /*
     * This branch is useful if the answer
     * has already been submitted.
     */
    const socket = getSocket();

    const isLastQuestion =
      questionNumber >=
      totalQuestions;

    if (isLastQuestion) {
      socket.emit(
        "player_finished",
        {
          code,
        },
      );

      return;
    }

    socket.emit(
      "next_question",
      {
        code,
      },
    );
  }

  // ==================================================
  // FINISH QUIZ
  // ==================================================

  function submitQuiz() {
    if (
      submitting ||
      movingNext.current
    ) {
      return;
    }

    const socket = getSocket();

    /*
     * If the final answer hasn't been
     * submitted yet, submit it first.
     */
    if (!answerSubmitted) {
      if (
        selected === null &&
        timeLeft > 0
      ) {
        return;
      }

      movingNext.current =
        true;

      submitAnswer();

      return;
    }

    /*
     * Final answer is already submitted.
     */
    movingNext.current =
      true;

    socket.emit(
      "player_finished",
      {
        code,
      },
    );
  }

  // ==================================================
  // LOADING
  // ==================================================

  if (
    loading &&
    !question
  ) {
    return (
      <main className="page-texture">
        <section className="center-page">
          <div className="form-card">
            <div className="form-kicker">
              Get ready
            </div>

            <h1 className="form-title">
              {reconnecting.current
                ? "Reconnecting..."
                : "Loading..."}
            </h1>

            <p className="form-description">
              {reconnecting.current
                ? "Restoring your quiz session."
                : "Getting your question ready."}
            </p>
          </div>
        </section>
      </main>
    );
  }

  // ==================================================
  // ERROR
  // ==================================================

  if (
    error &&
    !question
  ) {
    return (
      <main className="page-texture">
        <section className="center-page">
          <div className="form-card">
            <div className="form-kicker">
              Connection problem
            </div>

            <h1 className="form-title">
              Reconnecting...
            </h1>

            <p className="form-description">
              {error}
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
              Waiting...
            </h1>

            <p className="form-description">
              Restoring your quiz.
            </p>
          </div>
        </section>
      </main>
    );
  }

  // ==================================================
  // QUIZ UI
  // ==================================================

  const isLastQuestion =
    questionNumber >=
    totalQuestions;

  const nextDisabled =
    submitting ||
    movingNext.current ||
    (
      selected === null &&
      timeLeft > 0
    );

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
                  selected ===
                  index;

                return (
                  <button
                    key={`${question.id}-${index}`}
                    className={`option ${
                      isSelected
                        ? "selected"
                        : ""
                    } ${
                      answerSubmitted &&
                      isSelected
                        ? correct
                          ? "correct"
                          : "incorrect"
                        : ""
                    }`}
                    onClick={() =>
                      selectAnswer(
                        index,
                      )
                    }
                    disabled={
                      answerSubmitted ||
                      submitting ||
                      movingNext.current ||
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

          {answerSubmitted && (
            <div
              style={{
                marginTop: 20,
                padding: 14,
                borderRadius: 14,
                border:
                  "1px solid var(--border)",
                background:
                  correct
                    ? "rgba(180, 255, 60, .14)"
                    : "rgba(255, 107, 95, .10)",
              }}
            >
              <strong>
                {expired
                  ? "Time's up!"
                  : correct
                    ? "Correct! 🎉"
                    : "Not quite!"}
              </strong>

              {pointsEarned > 0 && (
                <span
                  style={{
                    marginLeft: 8,
                  }}
                >
                  +{pointsEarned} pts
                </span>
              )}
            </div>
          )}

          {/* ========================================
              ACTIONS
          ======================================== */}

          <div className="quiz-actions">
            <span className="score-small">
              {reconnecting.current
                ? "Reconnecting..."
                : expired
                  ? "Time's up"
                  : answerSubmitted
                    ? "Answer locked ✓"
                    : selected !== null
                      ? "Answer selected"
                      : "Choose an answer"}
            </span>

            {!isLastQuestion ? (
              <button
                className="btn btn-primary"
                onClick={
                  nextQuestion
                }
                disabled={
                  nextDisabled
                }
              >
                {submitting
                  ? "Checking..."
                  : movingNext.current
                    ? "Loading..."
                    : "Next question →"}
              </button>
            ) : (
              <button
                className="btn btn-dark"
                onClick={
                  submitQuiz
                }
                disabled={
                  submitting ||
                  movingNext.current ||
                  (
                    selected === null &&
                    timeLeft > 0
                  )
                }
              >
                {submitting
                  ? "Checking..."
                  : movingNext.current
                    ? "Finishing..."
                    : "Submit quiz"}
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}