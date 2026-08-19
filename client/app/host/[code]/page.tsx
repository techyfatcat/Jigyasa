"use client";

import {
  useEffect,
  useState,
} from "react";

import {
  useParams,
  useRouter,
} from "next/navigation";

import { getSocket } from "@/lib/socket";
import { getQuiz } from "@/lib/api";

type Player = {
  socketId: string;
  name: string;
  score: number;
};

export default function HostPage() {
  const params = useParams();
  const router = useRouter();

  const code = String(
    params.code
  ).toUpperCase();

  const [title, setTitle] =
    useState("");

  const [players, setPlayers] =
    useState<Player[]>([]);

  const [status, setStatus] =
    useState("lobby");

  const [ending, setEnding] =
    useState(false);

  useEffect(() => {
    const hostId =
      localStorage.getItem(
        "jigyasa_host_id"
      );

    if (!hostId) {
      router.replace(
        "/host/create"
      );
      return;
    }

    const socket = getSocket();

    socket.connect();

    async function load() {
      try {
        const result =
          await getQuiz(code);

        setTitle(
          result.quiz.title
        );

        setStatus(
          result.quiz.status
        );

        setPlayers(
          result.quiz.players || []
        );

        socket.emit(
          "join_host",
          {
            code,
            hostId,
          }
        );
      } catch {
        router.replace(
          "/host/create"
        );
      }
    }

    const onPlayers = (
      next: Player[]
    ) => {
      setPlayers(next);
    };

    const onQuestion = () => {
      setStatus("question");
    };

    const onFinished = () => {
      router.push(
        `/results/${code}`
      );
    };

    socket.on(
      "players_updated",
      onPlayers
    );

    socket.on(
      "question_started",
      onQuestion
    );

    socket.on(
      "quiz_finished",
      onFinished
    );

    load();

    return () => {
      socket.off(
        "players_updated",
        onPlayers
      );

      socket.off(
        "question_started",
        onQuestion
      );

      socket.off(
        "quiz_finished",
        onFinished
      );
    };
  }, [code, router]);

  function endQuiz() {
    const socket = getSocket();

    setEnding(true);

    socket.emit(
      "end_quiz",
      { code }
    );
  }

  return (
    <main className="page-texture">
      <nav className="navbar">
        <div className="navbar-inner">
          <div className="logo">
            <span className="logo-mark">
              J
            </span>
            Jigyasa
          </div>

          <span className="room-code">
            {code}
          </span>
        </div>
      </nav>

      <section className="app-page">
        <div className="page-heading">
          <div>
            <div className="form-kicker">
              Host control
            </div>

            <h1 className="page-title">
              {title}
            </h1>
          </div>

          <div>
            <div className="players-count">
              Status
            </div>

            <strong>
              {status}
            </strong>
          </div>
        </div>

        <div className="panel">
          <div className="form-kicker">
            Live players
          </div>

          <div
            className="players"
            style={{
              marginTop: 18,
            }}
          >
            {players.map(
              (player, index) => (
                <div
                  className="player"
                  key={
                    player.socketId ||
                    `${player.name}-${index}`
                  }
                >
                  {player.name}
                </div>
              )
            )}
          </div>

          {players.length === 0 && (
            <p
              style={{
                color:
                  "var(--muted)",
                marginTop: 20,
              }}
            >
              Waiting for players...
            </p>
          )}
        </div>

        {status ===
          "question" && (
          <div className="host-controls">
            <button
              className="btn end-btn"
              onClick={endQuiz}
              disabled={ending}
            >
              {ending
                ? "Ending..."
                : "End quiz"}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}