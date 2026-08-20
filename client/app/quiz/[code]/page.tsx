"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useParams, useRouter } from "next/navigation";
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

  const questionStartedAt =
    useRef<number | null>(null);

  const timerTriggered =
    useRef(false);

  const submittingRef =
    useRef(false);

  const finishedRef =
    useRef(false);

  // ==================================================
  // REJOIN QUIZ
  // ==================================================

  const rejoinQuiz = useCallback(() => {
    const socket = getSocket();

    const playerName =
      localStorage.getItem(
        "jigyasa_player_name"
      );

    if (!playerName) {
      router.replace(
        `/join?code=${code}`
      );

      return;
    }

    socket.emit(
      "join_quiz",
      {
        code,
        name: playerName,
      }
    );
  }, [code, router]);

  // ==================================================
  // SUBMIT ANSWER
  // ==================================================

  const submitAnswer = useCallback(
    (automatic = false) => {
      if (
        submittingRef.current ||
        answerSubmitted
      ) {
        return;
      }

      const socket = getSocket();

      if (!socket.connected) {
        setError(
          "Connection lost. Please wait for reconnection."
        );

        return;
      }

      submittingRef.current = true;

      setSubmitting(true);

      socket.emit(
        "submit_answer",
        {
          code,
          answer: selected ?? -1,
        }
      );

      if (automatic) {
        setExpired(true);
      }
    },
    [
      answerSubmitted,
      code,
      selected,
    ]
  );

  // ==================================================
  // SOCKET EVENTS
  // ==================================================

  useEffect(() => {
    const socket = getSocket();

    let cancelled = false;

    // ================================================
    // QUESTION STARTED
    // ================================================

    const onQuestion = (
      data: {
        question: Question;
        questionNumber: number;
        totalQuestions: number;
        startedAt: number;
        answered?: boolean;
      }
    ) => {
      if (cancelled) {
        return;
      }

      questionStartedAt.current =
        data.startedAt;

      timerTriggered.current =
        false;

      submittingRef.current =
        false;

      setQuestion(
        data.question
      );

      setQuestionNumber(
        data.questionNumber
      );

      setTotalQuestions(
        data.totalQuestions
      );

      setSelected(null);

      setAnswerSubmitted(
        Boolean(data.answered)
      );

      setCorrect(null);

      setPointsEarned(0);

      setExpired(false);

      setSubmitting(false);

      setError("");

      const elapsed = Math.floor(
        (Date.now() -
          data.startedAt) /
          1000
      );

      const remaining =
        Math.max(
          0,
          data.question.duration -
            elapsed
        );

      setTimeLeft(
        remaining
      );

      setLoading(false);

      if (data.answered) {
        timerTriggered.current =
          true;
      }
    };

    // ================================================
    // ANSWER RESULT
    // ================================================

    const onAnswerResult = (
      data: AnswerResult
    ) => {
      if (cancelled) {
        return;
      }

      submittingRef.current =
        false;

      setSubmitting(false);

      setAnswerSubmitted(true);

      setCorrect(
        data.correct
      );

      setPointsEarned(
        data.points
      );

      if (
        typeof data.totalScore ===
        "number"
      ) {
        setScore(
          data.totalScore
        );
      } else {
        setScore(
          (current) =>
            current + data.points
        );
      }

      if (data.expired) {
        setExpired(true);
        setTimeLeft(0);
      }
    };

    // ================================================
    // QUIZ FINISHED
    // ================================================

    const onFinished = () => {
      if (
        cancelled ||
        finishedRef.current
      ) {
        return;
      }

      finishedRef.current =
        true;

      router.replace(
        `/results/${code}`
      );
    };

    // ================================================
    // ERROR
    // ================================================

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
        message
      );

      setError(message);

      setSubmitting(false);

      submittingRef.current =
        false;
    };

    // ================================================
    // CONNECT
    // ================================================

    const onConnect = () => {
      if (cancelled) {
        return;
      }

      rejoinQuiz();
    };

    // ================================================
    // DISCONNECT
    // ================================================

    const onDisconnect = () => {
      if (cancelled) {
        return;
      }

      setError(
        "Connection lost. Reconnecting..."
      );
    };

    socket.on(
      "question_started",
      onQuestion
    );

    socket.on(
      "answer_result",
      onAnswerResult
    );

    socket.on(
      "quiz_finished",
      onFinished
    );

    socket.on(
      "error_message",
      onError
    );

    socket.on(
      "connect",
      onConnect
    );

    socket.on(
      "disconnect",
      onDisconnect
    );

    if (!socket.connected) {
      socket.connect();
    } else {
      rejoinQuiz();
    }

    return () => {
      cancelled = true;

      socket.off(
        "question_started",
        onQuestion
      );

      socket.off(
        "answer_result",
        onAnswerResult
      );

      socket.off(
        "quiz_finished",
        onFinished
      );

      socket.off(
        "error_message",
        onError
      );

      socket.off(
        "connect",
        onConnect
      );

      socket.off(
        "disconnect",
        onDisconnect
      );
    };
  }, [
    code,
    rejoinQuiz,
    router,
  ]);

  // ==================================================
  // SYNCHRONIZED TIMER
  // ==================================================

  useEffect(() => {
    if (!question) {
      return;
    }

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
              1000
          );

        const remaining =
          Math.max(
            0,
            question.duration -
              elapsed
          );

        setTimeLeft(
          remaining
        );

        /*
         * Timer reaching zero automatically
         * submits the current answer.
         *
         * It does NOT move the question.
         * The server moves everyone together.
         */
        if (
          remaining <= 0 &&
          !timerTriggered.current &&
          !answerSubmitted &&
          !submittingRef.current
        ) {
          timerTriggered.current =
            true;

          submitAnswer(true);
        }
      }, 250);

    return () => {
      window.clearInterval(
        interval
      );
    };
  }, [
    question,
    answerSubmitted,
    submitAnswer,
  ]);

  // ==================================================
  // SELECT ANSWER
  // ==================================================

  function selectAnswer(
    index: number
  ) {
    if (
      answerSubmitted ||
      submittingRef.current ||
      timeLeft <= 0
    ) {
      return;
    }

    setSelected(index);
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
              Loading...
            </h1>

            <p className="form-description">
              Getting your question ready.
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
  // WAITING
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
              Waiting for the host to start
              the quiz.
            </p>
          </div>
        </section>
      </main>
    );
  }

  const isLastQuestion =
    questionNumber >=
    totalQuestions;

  // ==================================================
  // QUIZ UI
  // ==================================================

  return (
    <main className="page-texture">
      <section className="quiz-shell">

        {/* TOP BAR */}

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

        {/* QUESTION */}

        <div className="question-card">
          <div className="question-number">
            Pick one
          </div>

          <h1 className="question-text">
            {question.text}
          </h1>

          {/* OPTIONS */}

          <div className="options">
            {question.options.map(
              (
                option,
                index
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
                        index
                      )
                    }
                    disabled={
                      answerSubmitted ||
                      submitting ||
                      timeLeft <= 0
                    }
                  >
                    <span className="option-letter">
                      {String.fromCharCode(
                        65 + index
                      )}
                    </span>

                    <span>
                      {option}
                    </span>
                  </button>
                );
              }
            )}
          </div>

          {/* FEEDBACK */}

          {answerSubmitted && (
            <div
              style={{
                marginTop: 20,
                padding: 14,
                borderRadius: 14,
                border:
                  "1px solid var(--border)",
                background:
                  expired
                    ? "rgba(255, 193, 7, .10)"
                    : correct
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

          {/* ACTIONS */}

          <div className="quiz-actions">
            <span className="score-small">
              {expired
                ? "Waiting for next question..."
                : answerSubmitted
                  ? "Answer locked ✓ — waiting..."
                  : selected !== null
                    ? "Answer selected"
                    : "Choose an answer"}
            </span>

            <button
              className="btn btn-primary"
              onClick={() =>
                submitAnswer(false)
              }
              disabled={
                selected === null ||
                submitting ||
                answerSubmitted ||
                timeLeft <= 0
              }
            >
              {submitting
                ? "Checking..."
                : answerSubmitted
                  ? "Answer locked ✓"
                  : isLastQuestion
                    ? "Submit answer"
                    : "Lock answer"}
            </button>
          </div>

          {/* WAITING */}

          {answerSubmitted && (
            <div
              style={{
                marginTop: 14,
                textAlign: "center",
                opacity: 0.7,
                fontSize: 14,
              }}
            >
              {isLastQuestion
                ? "Waiting for the quiz to finish..."
                : "Waiting for the next question..."}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}