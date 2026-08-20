"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createQuiz } from "@/lib/api";

const quiz = {
  id: "aiml-feature-preprocessing",
  icon: "⚙️",
  title:
    "Feature Scaling, Engineering & Selection",
  description:
    "Normalization, standardization, feature engineering and feature selection in AIML.",
  topic: "AIML",
  questions: 15,
  duration: 15,
};

const questions = [
  {
    id: "aiml-1",
    text: "What is the primary purpose of feature scaling in machine learning?",
    options: [
      "To increase the number of features",
      "To bring features to comparable scales",
      "To remove all categorical features",
      "To increase the size of the dataset",
    ],
    correct: 1,
    duration: 15,
  },
  {
    id: "aiml-2",
    text: "Which technique typically scales values to a fixed range such as 0 to 1?",
    options: [
      "Standardization",
      "Normalization",
      "Feature selection",
      "One-hot encoding",
    ],
    correct: 1,
    duration: 15,
  },
  {
    id: "aiml-3",
    text: "Which technique transforms a feature using its mean and standard deviation?",
    options: [
      "Normalization",
      "Standardization",
      "Feature extraction",
      "Label encoding",
    ],
    correct: 1,
    duration: 15,
  },
  {
    id: "aiml-4",
    text: "What is the mean of a standardised feature under standard z-score scaling?",
    options: [
      "0",
      "1",
      "-1",
      "100",
    ],
    correct: 0,
    duration: 15,
  },
  {
    id: "aiml-5",
    text: "Which statistic is used as the denominator in z-score standardization?",
    options: [
      "Mean",
      "Median",
      "Standard deviation",
      "Range",
    ],
    correct: 2,
    duration: 15,
  },
  {
    id: "aiml-6",
    text: "Which of the following is an example of feature engineering?",
    options: [
      "Deleting the training dataset",
      "Creating age from a date of birth",
      "Increasing the learning rate",
      "Changing the model optimizer",
    ],
    correct: 1,
    duration: 15,
  },
  {
    id: "aiml-7",
    text: "Why is feature engineering useful?",
    options: [
      "It can create more informative representations of data",
      "It always removes the need for training",
      "It guarantees 100% accuracy",
      "It eliminates the need for evaluation",
    ],
    correct: 0,
    duration: 15,
  },
  {
    id: "aiml-8",
    text: "Which technique converts a categorical variable into multiple binary features?",
    options: [
      "Standardization",
      "One-hot encoding",
      "Normalization",
      "PCA",
    ],
    correct: 1,
    duration: 15,
  },
  {
    id: "aiml-9",
    text: "What is feature selection?",
    options: [
      "Selecting the most useful features for a model",
      "Creating a completely new dataset",
      "Selecting the machine learning algorithm",
      "Increasing the number of observations",
    ],
    correct: 0,
    duration: 15,
  },
  {
    id: "aiml-10",
    text: "Which is a filter method for feature selection?",
    options: [
      "Correlation analysis",
      "Random forest training",
      "Grid search",
      "Neural network backpropagation",
    ],
    correct: 0,
    duration: 15,
  },
  {
    id: "aiml-11",
    text: "What is one major benefit of feature selection?",
    options: [
      "It always increases dataset size",
      "It can reduce dimensionality and irrelevant information",
      "It guarantees no overfitting",
      "It removes the need for preprocessing",
    ],
    correct: 1,
    duration: 15,
  },
  {
    id: "aiml-12",
    text: "Which feature selection approach evaluates subsets of features using a machine learning model?",
    options: [
      "Filter method",
      "Wrapper method",
      "Normalization",
      "Encoding",
    ],
    correct: 1,
    duration: 15,
  },
  {
    id: "aiml-13",
    text: "Which approach performs feature selection as part of the model training process?",
    options: [
      "Embedded method",
      "Normalization",
      "Manual scaling",
      "Data augmentation",
    ],
    correct: 0,
    duration: 15,
  },
  {
    id: "aiml-14",
    text: "Why can irrelevant features be problematic?",
    options: [
      "They can add noise and increase model complexity",
      "They always improve accuracy",
      "They reduce the dataset to zero",
      "They automatically normalize all values",
    ],
    correct: 0,
    duration: 15,
  },
  {
    id: "aiml-15",
    text: "Which sequence is most appropriate for a typical ML preprocessing workflow?",
    options: [
      "Feature engineering → feature selection/scaling → model training",
      "Model training → delete features → collect data",
      "Prediction → feature collection → preprocessing",
      "Testing → remove labels → model selection",
    ],
    correct: 0,
    duration: 15,
  },
];

export default function CreateQuizPage() {
  const router = useRouter();

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  async function handleCreate() {
    try {
      setLoading(true);
      setError("");

      const hostId =
        crypto.randomUUID();

      const result =
        await createQuiz({
          title: quiz.title,
          questions,
          hostId,
        });

      const quizCode = result.quiz.code;

      if (!quizCode) {
        console.error(
          "Unexpected createQuiz response:",
          result
        );

        throw new Error(
          "Quiz was created but no room code was returned."
        );
      }

      localStorage.setItem(
        "jigyasa_host_id",
        hostId
      );

      router.push(
        `/lobby/${quizCode}?host=true`
      );
    } catch (err) {
      console.error(
        "Create quiz error:",
        err
      );

      setError(
        err instanceof Error
          ? err.message
          : "Unable to create quiz."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="page-texture">
      <nav className="navbar">
        <div className="navbar-inner">
          <Link
            href="/"
            className="logo"
          >
            <span className="logo-mark">
              J
            </span>

            Jigyasa
          </Link>
        </div>
      </nav>

      <section className="center-page">
        <div
          className="form-card"
          style={{
            width:
              "min(720px, 100%)",
          }}
        >
          <div className="form-kicker">
            Pre-built quiz
          </div>

          <h1 className="form-title">
            Pick your topic.
          </h1>

          <p className="form-description">
            Host a ready-made AIML quiz
            covering feature scaling,
            feature engineering and
            feature selection.
          </p>

          <div
            className="quiz-card"
            style={{
              width: "100%",
              cursor: "default",
              boxShadow:
                "5px 6px 0 var(--accent)",
              borderColor:
                "var(--ink)",
            }}
          >
            <div className="quiz-icon">
              {quiz.icon}
            </div>

            <div className="quiz-name">
              {quiz.title}
            </div>

            <div className="quiz-meta">
              {quiz.description}
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginTop: 18,
              }}
            >
              <span className="room-code">
                {quiz.topic}
              </span>

              <span
                style={{
                  padding:
                    "9px 13px",
                  border:
                    "1px solid var(--border)",
                  borderRadius: 10,
                  background:
                    "white",
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                {quiz.questions} questions
              </span>

              <span
                style={{
                  padding:
                    "9px 13px",
                  border:
                    "1px solid var(--border)",
                  borderRadius: 10,
                  background:
                    "white",
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                {quiz.duration}s / question
              </span>
            </div>
          </div>

          {error && (
            <div
              style={{
                marginTop: 18,
                padding: 14,
                border:
                  "1px solid var(--danger)",
                borderRadius: 14,
                color:
                  "var(--danger)",
                background:
                  "rgba(255,107,95,.08)",
                fontWeight: 700,
              }}
            >
              {error}
            </div>
          )}

          <button
            className="btn btn-primary form-submit"
            onClick={handleCreate}
            disabled={loading}
          >
            {loading
              ? "Creating lobby..."
              : "Create lobby →"}
          </button>
        </div>
      </section>
    </main>
  );
}