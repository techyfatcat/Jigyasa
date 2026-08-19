export type QuizStatus =
  | "lobby"
  | "question"
  | "finished";

export type Question = {
  id: string;
  text: string;
  options: string[];
  correct: number;
  duration: number;
};

export type Player = {
  id: string;
  name: string;
  score: number;
  answered: boolean;
};

export type Quiz = {
  id: string;
  code: string;
  title: string;
  hostId: string;
  questions: Question[];
  players: Player[];
  status: QuizStatus;
  currentQuestion: number;
  questionStartedAt: number | null;
};