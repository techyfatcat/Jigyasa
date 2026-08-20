const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:5000";

export type Question = {
  id: string;
  text: string;
  options: string[];
  correct: number;
  duration: number;
};

export type Player = {
  id?: string;
  socketId: string;
  name: string;
  score: number;
  answered?: boolean;
};

export type Quiz = {
  id?: string;
  code: string;
  title: string;
  hostId: string;
  questions: Question[];
  players: Player[];
  status:
    | "lobby"
    | "question"
    | "finished";
  currentQuestion: number;
  questionStartedAt:
    | number
    | string
    | null;
};

export type QuizResponse = {
  quiz: Quiz;
};

export async function createQuiz(data: {
  title: string;
  questions: Question[];
  hostId: string;
}) {
  const response = await fetch(
    `${API_URL}/api/quizzes`,
    {
      method: "POST",
      headers: {
        "Content-Type":
          "application/json",
      },
      body: JSON.stringify(data),
    }
  );

  const result =
    await response.json();

  if (!response.ok) {
    throw new Error(
      result.message ||
        "Failed to create quiz"
    );
  }

  /*
   * The server currently returns the quiz
   * object directly.
   *
   * Normalize it so the rest of the
   * frontend always receives:
   *
   * {
   *   quiz: {...}
   * }
   */
  return {
    quiz: result.quiz ?? result,
  } as QuizResponse;
}

export async function getQuiz(
  code: string
) {
  const response = await fetch(
    `${API_URL}/api/quizzes/${code}`,
    {
      cache: "no-store",
    }
  );

  const result =
    await response.json();

  if (!response.ok) {
    throw new Error(
      result.message ||
        "Quiz not found"
    );
  }

  /*
   * Normalize both possible server
   * response shapes:
   *
   * { quiz: {...} }
   *
   * or
   *
   * {...}
   */
  return {
    quiz: result.quiz ?? result,
  } as QuizResponse;
}