/*
 * Wire contract shared with the browser.
 *
 * client/src/lib/events.ts mirrors this file. Keep both in
 * sync: a mismatch here is what previously produced events
 * that one side emitted and the other side never handled.
 */

export type QuizStatus = "lobby" | "live" | "finished";

export type Question = {
  id: string;
  text: string;
  options: string[];
  correct: number;
  duration: number;
};

/* A question as it is sent to a player: never includes `correct`. */
export type PublicQuestion = Omit<Question, "correct">;

export type PublicPlayer = {
  playerId: string;
  name: string;
  score: number;
  finished: boolean;
};

export type PlayerState = {
  status: QuizStatus;
  code: string;
  title: string;
  playerId: string;
  score: number;
  finished: boolean;
  question: PublicQuestion | null;
  questionNumber: number;
  totalQuestions: number;
  startedAt: number | null;
  answered: boolean;
};

export type QuestionStartedPayload = {
  question: PublicQuestion;
  questionNumber: number;
  totalQuestions: number;
  startedAt: number;
  answered: boolean;
};

export type AnswerResultPayload = {
  correct: boolean;
  points: number;
  totalScore: number;
  expired: boolean;
  correctOption: number;
};

export type ClientToServerEvents = {
  join_host: (payload: { code: string; hostId: string }) => void;
  join_quiz: (payload: {
    code: string;
    playerId: string;
    name: string;
  }) => void;
  get_state: (payload: { code: string }) => void;
  start_quiz: (payload: { code: string }) => void;
  submit_answer: (payload: { code: string; answer: number }) => void;
  next_question: (payload: { code: string }) => void;
  player_finished: (payload: { code: string }) => void;
  end_quiz: (payload: { code: string }) => void;
};

export type ServerToClientEvents = {
  host_joined: (payload: {
    quiz: {
      code: string;
      title: string;
      status: QuizStatus;
      players: PublicPlayer[];
    };
  }) => void;
  quiz_joined: (payload: {
    quiz: { code: string; title: string; status: QuizStatus };
    playerId: string;
    reconnected: boolean;
  }) => void;
  state_sync: (payload: PlayerState) => void;
  players_updated: (players: PublicPlayer[]) => void;
  leaderboard_updated: (players: PublicPlayer[]) => void;
  quiz_started: () => void;
  question_started: (payload: QuestionStartedPayload) => void;
  answer_result: (payload: AnswerResultPayload) => void;
  player_finished: (payload: { score: number }) => void;
  quiz_finished: (players: PublicPlayer[]) => void;
  error_message: (payload: { message: string }) => void;
};

export type SocketData = {
  role?: "host" | "player";
  quizCode?: string;
  hostId?: string;
  playerId?: string;
};
