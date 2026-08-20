"use client";

import { useEffect, useState } from "react";
import {
  useParams,
  useRouter,
  useSearchParams,
} from "next/navigation";
import Link from "next/link";

import { getSocket } from "@/lib/socket";
import { getQuiz } from "@/lib/api";

type Player = {
  socketId?: string;
  id?: string;
  name: string;
  score?: number;
};

type QuizInfo = {
  code: string;
  title: string;
  status?: "lobby" | "question" | "finished";
  players?: Player[];
};

type HostJoinedData = {
  quiz?: QuizInfo;
};

type QuizJoinedData = {
  quiz?: QuizInfo;
};

type SocketErrorData = {
  message?: string;
};

export default function LobbyPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();

  const code = String(params.code).toUpperCase();
  const isHost =
    searchParams.get("host") === "true";

  const [title, setTitle] =
    useState("Quiz");

  const [players, setPlayers] =
    useState<Player[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [starting, setStarting] =
    useState(false);

  const [started, setStarted] =
    useState(false);

  const [error, setError] =
    useState("");

  useEffect(() => {
    const socket = getSocket();

    if (!socket.connected) {
      socket.connect();
    }

    let cancelled = false;

    const hostId =
      localStorage.getItem(
        "jigyasa_host_id"
      );

    const playerName =
      searchParams.get("name") ||
      localStorage.getItem(
        "jigyasa_player_name"
      ) ||
      "";

    // ==================================================
    // LOAD LOBBY
    // ==================================================

    async function loadLobby() {
      try {
        const response =
          await getQuiz(code);

        if (cancelled) {
          return;
        }

        const quiz = response.quiz;

        setTitle(quiz.title);
        setPlayers(
          quiz.players || []
        );

        /*
         * Host must remain in the lobby/control
         * room even after the quiz starts.
         */

        if (isHost) {
          if (!hostId) {
            setError(
              "Host ID is missing. Please create a new quiz."
            );

            setLoading(false);
            return;
          }

          socket.emit(
            "join_host",
            {
              code,
              hostId,
            }
          );

          setLoading(false);
          return;
        }

        // ==============================================
        // PLAYER
        // ==============================================

        if (
          quiz.status ===
          "question"
        ) {
          router.replace(
            `/quiz/${code}`
          );

          return;
        }

        if (
          quiz.status ===
          "finished"
        ) {
          router.replace(
            `/results/${code}`
          );

          return;
        }

        if (!playerName) {
          setError(
            "Player name is missing."
          );

          setLoading(false);
          return;
        }

        localStorage.setItem(
          "jigyasa_player_name",
          playerName
        );

        socket.emit(
          "join_quiz",
          {
            code,
            name: playerName,
          }
        );

        setLoading(false);
      } catch (error) {
        console.error(error);

        if (!cancelled) {
          setError(
            error instanceof Error
              ? error.message
              : "Unable to load lobby."
          );

          setLoading(false);
        }
      }
    }

    // ==================================================
    // PLAYERS UPDATED
    // ==================================================

    const handlePlayersUpdated = (
      nextPlayers: Player[]
    ) => {
      if (cancelled) {
        return;
      }

      setPlayers(
        nextPlayers || []
      );
    };

    // ==================================================
    // HOST JOINED
    // ==================================================

    const handleHostJoined = (
      data: HostJoinedData
    ) => {
      if (cancelled) {
        return;
      }

      setTitle(
        data.quiz?.title ||
          "Quiz"
      );

      setPlayers(
        data.quiz?.players ||
          []
      );

      setLoading(false);
    };

    // ==================================================
    // PLAYER JOINED
    // ==================================================

    const handleQuizJoined = (
      data: QuizJoinedData
    ) => {
      if (cancelled) {
        return;
      }

      setTitle(
        data.quiz?.title ||
          "Quiz"
      );

      setLoading(false);
    };

    // ==================================================
    // QUIZ STARTED
    // ==================================================

    const handleQuizStarted = () => {
      if (cancelled) {
        return;
      }

      setStarting(false);
      setStarted(true);

      /*
       * Host stays here.
       *
       * Players navigate when the server
       * emits question_started.
       */
    };

    // ==================================================
    // QUESTION STARTED
    // ==================================================

    const handleQuestionStarted = () => {
      if (cancelled) {
        return;
      }

      /*
       * Only players leave the lobby.
       *
       * Host remains on:
       * /lobby/[code]?host=true
       */

      if (!isHost) {
        router.replace(
          `/quiz/${code}`
        );
      }
    };

    // ==================================================
    // QUIZ FINISHED
    // ==================================================

    const handleQuizFinished = () => {
      if (cancelled) {
        return;
      }

      router.replace(
        `/results/${code}`
      );
    };

    // ==================================================
    // ERROR
    // ==================================================

    const handleError = (
      data: SocketErrorData
    ) => {
      if (cancelled) {
        return;
      }

      console.error(
        "Socket error:",
        data
      );

      setError(
        data.message ||
          "Something went wrong."
      );

      setStarting(false);
      setLoading(false);
    };

    socket.on(
      "players_updated",
      handlePlayersUpdated
    );

    socket.on(
      "host_joined",
      handleHostJoined
    );

    socket.on(
      "quiz_joined",
      handleQuizJoined
    );

    socket.on(
      "quiz_started",
      handleQuizStarted
    );

    socket.on(
      "question_started",
      handleQuestionStarted
    );

    socket.on(
      "quiz_finished",
      handleQuizFinished
    );

    socket.on(
      "error_message",
      handleError
    );

    loadLobby();

    return () => {
      cancelled = true;

      socket.off(
        "players_updated",
        handlePlayersUpdated
      );

      socket.off(
        "host_joined",
        handleHostJoined
      );

      socket.off(
        "quiz_joined",
        handleQuizJoined
      );

      socket.off(
        "quiz_started",
        handleQuizStarted
      );

      socket.off(
        "question_started",
        handleQuestionStarted
      );

      socket.off(
        "quiz_finished",
        handleQuizFinished
      );

      socket.off(
        "error_message",
        handleError
      );
    };
  }, [
    code,
    isHost,
    router,
    searchParams,
  ]);

  // ==================================================
  // START QUIZ
  // ==================================================

  function startQuiz() {
    if (players.length === 0) {
      setError(
        "At least one player must join before starting."
      );

      return;
    }

    const socket = getSocket();

    setError("");
    setStarting(true);

    socket.emit(
      "start_quiz",
      {
        code,
      }
    );
  }

  // ==================================================
  // END QUIZ
  // ==================================================

  function endQuiz() {
    const socket = getSocket();

    socket.emit(
      "end_quiz",
      {
        code,
      }
    );
  }

  // ==================================================
  // LOADING
  // ==================================================

  if (loading) {
    return (
      <main className="page-texture">
        <section className="center-page">
          <div className="form-card">
            <div className="form-kicker">
              {isHost
                ? "HOST LOBBY"
                : "JOINING ROOM"}
            </div>

            <h1 className="form-title">
              {isHost
                ? "Setting up lobby..."
                : "Joining lobby..."}
            </h1>

            <p className="form-description">
              Room code: {code}
            </p>
          </div>
        </section>
      </main>
    );
  }

  // ==================================================
  // UI
  // ==================================================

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

          <div className="room-code">
            {code}
          </div>
        </div>
      </nav>

      <section className="app-page">
        {/* HEADER */}

        <div className="page-heading">
          <div>
            <div className="form-kicker">
              {isHost
                ? started
                  ? "QUIZ LIVE"
                  : "HOST LOBBY"
                : "PLAYER LOBBY"}
            </div>

            <h1 className="page-title">
              {title}
            </h1>
          </div>

          <div>
            <div className="players-count">
              PLAYERS
            </div>

            <strong>
              {players.length}
            </strong>
          </div>
        </div>

        {/* MAIN GRID */}

        <div className="lobby-layout">
          {/* ROOM */}

          <div className="panel">
            <div className="form-kicker">
              ROOM CODE
            </div>

            <div className="big-code">
              {code}
            </div>

            <p className="players-count">
              {isHost
                ? "Share this code with the players."
                : "Waiting for the host to start..."}
            </p>

            {/* HOST CONTROLS */}

            {isHost &&
              !started && (
                <button
                  className="btn btn-primary"
                  style={{
                    width: "100%",
                    marginTop: 25,
                  }}
                  onClick={startQuiz}
                  disabled={
                    starting ||
                    players.length ===
                      0
                  }
                >
                  {starting
                    ? "Starting..."
                    : "Start quiz →"}
                </button>
              )}

            {isHost &&
              started && (
                <>
                  <div
                    style={{
                      marginTop: 24,
                      padding: 16,
                      borderRadius: 14,
                      border:
                        "1px solid var(--border)",
                      background:
                        "rgba(180,255,60,.08)",
                    }}
                  >
                    <strong>
                      Quiz is live
                    </strong>

                    <p
                      style={{
                        marginTop: 5,
                        color:
                          "var(--muted)",
                        fontSize: 13,
                      }}
                    >
                      Players are answering
                      independently.
                    </p>
                  </div>

                  <button
                    className="btn btn-dark"
                    style={{
                      width: "100%",
                      marginTop: 15,
                    }}
                    onClick={endQuiz}
                  >
                    End quiz →
                  </button>
                </>
              )}
          </div>

          {/* PLAYERS */}

          <div className="panel">
            <div className="form-kicker">
              {players.length === 1
                ? "1 PLAYER"
                : `${players.length} PLAYERS`}
            </div>

            <div
              className="players"
              style={{
                marginTop: 18,
              }}
            >
              {players.map(
                (
                  player,
                  index
                ) => (
                  <div
                    className="player"
                    key={
                      player.socketId ||
                      player.id ||
                      `${player.name}-${index}`
                    }
                  >
                    {player.name}
                  </div>
                )
              )}
            </div>

            {players.length === 0 && (
              <div
                style={{
                  padding: 20,
                  color:
                    "var(--muted)",
                }}
              >
                Waiting for players...
              </div>
            )}
          </div>
        </div>

        {/* ERROR */}

        {error && (
          <div
            style={{
              marginTop: 18,
              padding: 14,
              borderRadius: 14,
              border:
                "1px solid var(--danger)",
              color:
                "var(--danger)",
              background:
                "rgba(255,107,95,.08)",
            }}
          >
            {error}
          </div>
        )}
      </section>
    </main>
  );
}