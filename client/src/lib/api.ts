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

  return result;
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

  return result;
}