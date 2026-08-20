"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Medal, RotateCcw, Trophy } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { getQuiz } from "@/lib/api";

type Player = {
  id?: string;
  socketId?: string;
  name: string;
  score: number;
};

type QuizResult = {
  title: string;
  players?: Player[];
};

export default function ResultsPage() {
  const params = useParams();

  const code =
    String(params.code).toUpperCase();

  const [players, setPlayers] =
    useState<Player[]>([]);

  const [title, setTitle] =
    useState("Quiz Results");

  const [loading, setLoading] =
    useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadResults() {
      try {
        const result =
          (await getQuiz(code)) as {
            quiz: QuizResult;
          };

        if (cancelled) {
          return;
        }

        setTitle(
          result.quiz.title ||
            "Quiz Results"
        );

        const sortedPlayers = [
          ...(result.quiz.players || []),
        ].sort(
          (a, b) =>
            b.score - a.score
        );

        setPlayers(
          sortedPlayers
        );
      } catch (error) {
        console.error(
          "Failed to load results:",
          error
        );

        if (!cancelled) {
          setPlayers([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadResults();

    return () => {
      cancelled = true;
    };
  }, [code]);

  function playerKey(
    player: Player,
    index: number
  ) {
    return `${player.name}-${player.socketId || player.id || index}-${index}`;
  }

  if (loading) {
    return (
      <main className="page-texture">
        <section className="center-page">
          <div className="form-card">
            <div className="form-kicker">
              FINAL RESULTS
            </div>

            <h1 className="form-title">
              Loading leaderboard...
            </h1>

            <p className="form-description">
              Preparing the final scores.
            </p>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="page-texture">
      <section className="quiz-shell">
        {/* TOP BAR */}
        <div className="quiz-top">
          <div>
            <div className="progress">
              {title}
            </div>

            <div
              className="score-small"
              style={{
                marginTop: 7,
              }}
            >
              Quiz complete
            </div>
          </div>

          <div className="timer">
            ✓
          </div>
        </div>

        {/* HEADER */}
        <motion.div
          initial={{
            opacity: 0,
            y: 20,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          className="question-card"
        >
          <div className="question-number">
            FINAL RESULTS
          </div>

          <div className="mt-5 flex items-center gap-4">
            <div
              className="
                flex
                h-16
                w-16
                shrink-0
                items-center
                justify-center
                rounded-2xl
                border
                border-[var(--accent)]
                bg-[var(--accent-soft)]
              "
            >
              <Trophy
                size={28}
                className="text-[var(--accent)]"
              />
            </div>

            <div className="min-w-0">
              <h1 className="question-text">
                Leaderboard
              </h1>

              <p className="score-small mt-2 truncate">
                {title}
              </p>
            </div>
          </div>
        </motion.div>

        {/* LEADERBOARD */}
        <motion.div
          initial={{
            opacity: 0,
            y: 20,
          }}
          animate={{
            opacity: 1,
            y: 0,
          }}
          transition={{
            delay: 0.12,
          }}
          className="question-card"
        >
          <div className="flex items-center justify-between">
            <div className="question-number">
              LEADERBOARD
            </div>

            <span className="score-small">
              {players.length}{" "}
              {players.length === 1
                ? "player"
                : "players"}
            </span>
          </div>

          <div className="mt-5 overflow-hidden rounded-2xl border border-[var(--border)]">
            {players.length === 0 ? (
              <div className="p-8 text-center">
                <p className="form-kicker">
                  No results
                </p>

                <p className="form-description mt-2">
                  We couldn&apos;t find any
                  players for this quiz.
                </p>
              </div>
            ) : (
              players.map(
                (
                  player,
                  index
                ) => {
                  const rank =
                    index + 1;

                  return (
                    <motion.div
                      key={playerKey(
                        player,
                        index
                      )}
                      initial={{
                        opacity: 0,
                        x: -10,
                      }}
                      animate={{
                        opacity: 1,
                        x: 0,
                      }}
                      transition={{
                        delay:
                          0.15 +
                          index * 0.035,
                      }}
                      className="
                        flex
                        items-center
                        gap-3
                        border-b
                        border-[var(--border)]
                        px-4
                        py-4
                        last:border-0
                        sm:px-5
                      "
                    >
                      {/* RANK */}
                      <div
                        className={`
                          flex
                          h-10
                          w-10
                          shrink-0
                          items-center
                          justify-center
                          rounded-xl
                          text-sm
                          font-bold
                          ${
                            rank === 1
                              ? "bg-[var(--accent)] text-black"
                              : "bg-[var(--surface)] text-[var(--muted)]"
                          }
                        `}
                      >
                        {rank === 1 ? (
                          <Trophy size={18} />
                        ) : rank === 2 ? (
                          <Medal size={18} />
                        ) : rank === 3 ? (
                          <Medal size={17} />
                        ) : (
                          rank
                        )}
                      </div>

                      {/* PLAYER */}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {player.name}
                        </p>

                        {rank === 1 && (
                          <p className="mt-0.5 text-[9px] font-semibold uppercase tracking-widest text-[var(--accent)]">
                            Winner
                          </p>
                        )}
                      </div>

                      {/* SCORE */}
                      <div className="text-right">
                        <p className="text-base font-semibold tabular-nums">
                          {player.score.toLocaleString()}
                        </p>

                        <p className="text-[10px] text-[var(--muted)]">
                          points
                        </p>
                      </div>
                    </motion.div>
                  );
                }
              )
            )}
          </div>
        </motion.div>

        {/* ACTIONS */}
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/"
            className="btn btn-dark flex flex-1 items-center justify-center gap-2"
          >
            <ArrowLeft size={16} />
            Home
          </Link>

          <Link
            href="/join"
            className="btn btn-primary flex flex-1 items-center justify-center gap-2"
          >
            <RotateCcw size={16} />
            Play again
          </Link>
        </div>
      </section>
    </main>
  );
}