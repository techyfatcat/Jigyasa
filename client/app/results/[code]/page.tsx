"use client";

import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import {
  ArrowLeft,
  Crown,
  RotateCcw,
  Trophy,
  Users,
  Target,
  Medal,
} from "lucide-react";

import { motion } from "motion/react";
import Link from "next/link";
import {
  useParams,
  useSearchParams,
} from "next/navigation";

import { getQuiz } from "@/lib/api";
import { getSocket } from "@/lib/socket";
import { readPlayerId } from "@/lib/player";

import type { PublicPlayer } from "@/lib/events";

/* The stored id cannot change while this page is open. */
function subscribeToNothing() {
  return () => {};
}

export default function ResultsPage() {
  const params = useParams();
  const searchParams = useSearchParams();

  const code =
    String(params.code).toUpperCase();

  const isHost =
    searchParams.get("host") === "true";

  const [players, setPlayers] =
    useState<PublicPlayer[]>([]);

  const [title, setTitle] =
    useState("Quiz Results");

  /*
   * Players are matched on their stored id, never on their
   * display name: two people called "Sam" both deserve to
   * see their own row highlighted.
   *
   * localStorage is an external store, and reading it this
   * way keeps the prerendered markup free of it.
   */
  const storedPlayerId = useSyncExternalStore(
    subscribeToNothing,
    readPlayerId,
    () => ""
  );

  const myPlayerId = isHost
    ? ""
    : storedPlayerId;

  const [loading, setLoading] =
    useState(true);

  useEffect(() => {
    async function loadResults() {
      try {
        const result =
          await getQuiz(code);

        setTitle(
          result.quiz.title
        );

        const sortedPlayers = [
          ...((result.quiz.players ??
            []) as PublicPlayer[]),
        ].sort(
          (a, b) => b.score - a.score
        );

        setPlayers(
          sortedPlayers
        );
      } catch (error) {
        console.error(
          "Failed to load results:",
          error
        );

        setPlayers([]);
      } finally {
        setLoading(false);
      }
    }

    loadResults();
  }, [code]);

  /*
   * Players who finish early open this page while others are
   * still answering, so the board keeps updating live.
   */
  useEffect(() => {
    const socket = getSocket();

    const onLeaderboard = (
      nextPlayers: PublicPlayer[]
    ) => {
      setPlayers(nextPlayers);
    };

    socket.on(
      "leaderboard_updated",
      onLeaderboard
    );

    socket.on(
      "quiz_finished",
      onLeaderboard
    );

    return () => {
      socket.off(
        "leaderboard_updated",
        onLeaderboard
      );

      socket.off(
        "quiz_finished",
        onLeaderboard
      );
    };
  }, []);

  // ==================================================
  // PLAYER RESULT
  // ==================================================

  const myPlayer = useMemo(() => {
    if (isHost || !myPlayerId) {
      return null;
    }

    return players.find(
      (player) =>
        player.playerId ===
        myPlayerId
    );
  }, [
    players,
    myPlayerId,
    isHost,
  ]);

  const myRank =
    myPlayer
      ? players.findIndex(
          (player) =>
            player.playerId ===
            myPlayer.playerId
        ) + 1
      : null;

  const myScore =
    myPlayer?.score ?? 0;

  // ==================================================
  // STATS
  // ==================================================

  const winner =
    players[0];

  const highestScore =
    winner?.score ?? 0;

  const averageScore =
    players.length > 0
      ? Math.round(
          players.reduce(
            (
              total,
              player
            ) =>
              total +
              player.score,
            0
          ) /
            players.length
        )
      : 0;

  const topThree =
    players.slice(0, 3);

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
                ? "QUIZ COMPLETE"
                : "RESULTS"}
            </div>

            <h1 className="form-title">
              Calculating...
            </h1>

            <p className="form-description">
              Preparing the final leaderboard.
            </p>

          </div>

        </section>

      </main>
    );
  }

  // ==================================================
  // MAIN
  // ==================================================

  return (
    <main className="page-texture">

      <section className="quiz-shell">

        {/* ==========================================
            TOP BAR
        ========================================== */}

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
              {isHost
                ? "Host results"
                : "Quiz complete"}
            </div>

          </div>

          <div className="timer">
            ✓
          </div>

        </div>


        {/* ==========================================
            HERO
        ========================================== */}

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
            {isHost
              ? "QUIZ COMPLETE"
              : "FINAL RESULTS"}
          </div>


          <div className="mt-5 flex items-center gap-4">

            <motion.div
              initial={{
                scale: 0.8,
                rotate: -8,
              }}
              animate={{
                scale: 1,
                rotate: 0,
              }}
              transition={{
                type: "spring",
                stiffness: 220,
                damping: 15,
              }}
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

              {isHost ? (
                <Crown
                  size={28}
                  className="text-[var(--accent)]"
                />
              ) : (
                <Trophy
                  size={28}
                  className="text-[var(--accent)]"
                />
              )}

            </motion.div>


            <div className="min-w-0">

              <h1 className="question-text">
                {isHost
                  ? "That's a wrap."
                  : "Quiz complete."}
              </h1>

              <p className="score-small mt-2 truncate">
                {title}
              </p>

            </div>

          </div>


          {/* ========================================
              PLAYER PERSONAL RESULT
          ======================================== */}

          {!isHost &&
            myPlayer && (
              <div className="mt-8">

                <div
                  className="
                    rounded-3xl
                    border
                    border-[var(--accent)]
                    bg-[var(--accent-soft)]
                    p-5
                  "
                >

                  <div className="flex items-end justify-between gap-4">

                    <div>

                      <p className="score-small">
                        Your final score
                      </p>

                      <p className="mt-1 text-4xl font-semibold tracking-tight">
                        {myScore.toLocaleString()}
                      </p>

                      <p className="mt-1 text-xs text-[var(--muted)]">
                        points
                      </p>

                    </div>


                    <div className="text-right">

                      <p className="score-small">
                        Final rank
                      </p>

                      <p className="mt-1 text-4xl font-semibold tracking-tight text-[var(--accent)]">
                        #{myRank}
                      </p>

                    </div>

                  </div>

                </div>

              </div>
            )}


          {/* ========================================
              HOST STATS
          ======================================== */}

          {isHost && (
            <div
              className="
                mt-8
                grid
                grid-cols-2
                gap-3
                sm:grid-cols-3
              "
            >

              <StatCard
                icon={<Users size={16} />}
                label="Players"
                value={players.length}
              />

              <StatCard
                icon={<Trophy size={16} />}
                label="Highest score"
                value={highestScore}
              />

              <StatCard
                icon={<Target size={16} />}
                label="Average score"
                value={averageScore}
                className="col-span-2 sm:col-span-1"
              />

            </div>
          )}

        </motion.div>


        {/* ==========================================
            PODIUM
        ========================================== */}

        {topThree.length > 0 && (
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

            <div className="question-number">
              TOP PLAYERS
            </div>


            <div
              className="
                mt-8
                grid
                grid-cols-1
                gap-3
                sm:grid-cols-3
                sm:items-end
              "
            >

              {topThree.map(
                (
                  player,
                  index
                ) => {

                  const rank =
                    index + 1;

                  const isMe =
                    !isHost &&
                    player.playerId ===
                      myPlayerId;

                  return (
                    <motion.div
                      key={player.playerId}
                      initial={{
                        opacity: 0,
                        y: 15,
                      }}
                      animate={{
                        opacity: 1,
                        y: 0,
                      }}
                      transition={{
                        delay:
                          0.18 +
                          index * 0.08,
                      }}
                      className={`
                        relative
                        rounded-3xl
                        border
                        p-5
                        text-center
                        ${
                          rank === 1
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] sm:order-2 sm:-translate-y-3"
                            : "border-[var(--border)] bg-[var(--surface)]"
                        }
                        ${
                          isMe
                            ? "ring-1 ring-[var(--accent)]"
                            : ""
                        }
                      `}
                    >

                      {rank === 1 && (
                        <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[var(--accent)] px-3 py-1 text-[9px] font-bold uppercase tracking-widest text-black">
                          Winner
                        </div>
                      )}


                      <div
                        className={`
                          mx-auto
                          flex
                          h-11
                          w-11
                          items-center
                          justify-center
                          rounded-2xl
                          ${
                            rank === 1
                              ? "bg-[var(--accent)] text-black"
                              : "bg-[var(--surface)] text-[var(--muted)]"
                          }
                        `}
                      >

                        {rank === 1 ? (
                          <Crown size={20} />
                        ) : (
                          <Medal size={19} />
                        )}

                      </div>


                      <p className="mt-4 truncate text-sm font-semibold">
                        {player.name}
                      </p>


                      {isMe && (
                        <p className="mt-1 text-[9px] font-semibold uppercase tracking-widest text-[var(--accent)]">
                          You
                        </p>
                      )}


                      <p className="mt-4 text-2xl font-semibold tabular-nums">
                        {player.score.toLocaleString()}
                      </p>

                      <p className="text-[10px] text-[var(--muted)]">
                        points
                      </p>

                    </motion.div>
                  );
                }
              )}

            </div>

          </motion.div>
        )}


        {/* ==========================================
            FULL LEADERBOARD
        ========================================== */}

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
            delay: 0.22,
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
                  We couldn&apos;t find any players for this quiz.
                </p>

              </div>

            ) : (

              players.map(
                (
                  player,
                  index
                ) => {

                  const isMe =
                    !isHost &&
                    player.playerId ===
                      myPlayerId;

                  return (
                    <motion.div
                      key={player.playerId}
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
                          0.25 +
                          index * 0.035,
                      }}
                      className={`
                        flex
                        items-center
                        gap-3
                        border-b
                        border-[var(--border)]
                        px-4
                        py-4
                        last:border-0
                        sm:px-5
                        ${
                          isMe
                            ? "bg-[var(--accent-soft)]"
                            : ""
                        }
                      `}
                    >

                      {/* RANK */}

                      <div
                        className={`
                          flex
                          h-9
                          w-9
                          shrink-0
                          items-center
                          justify-center
                          rounded-xl
                          text-xs
                          font-semibold
                          ${
                            index === 0
                              ? "bg-[var(--accent)] text-black"
                              : index === 1
                              ? "bg-white/10 text-white"
                              : index === 2
                              ? "bg-white/[0.07] text-white/70"
                              : "bg-[var(--surface)] text-[var(--muted)]"
                          }
                        `}
                      >
                        {index + 1}
                      </div>


                      {/* NAME */}

                      <div className="min-w-0 flex-1">

                        <p className="truncate text-sm font-medium">
                          {player.name}
                        </p>

                        {isMe && (
                          <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                            You
                          </p>
                        )}

                      </div>


                      {/* SCORE */}

                      <div className="text-right">

                        <p className="text-sm font-semibold tabular-nums">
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


        {/* ==========================================
            ACTIONS
        ========================================== */}

        <div className="flex flex-col gap-3 sm:flex-row">

          <Link
            href="/"
            className="btn btn-dark flex flex-1 items-center justify-center gap-2"
          >
            <ArrowLeft size={16} />
            Home
          </Link>


          {isHost ? (

            <Link
              href="/host/create"
              className="btn btn-primary flex flex-1 items-center justify-center gap-2"
            >
              <RotateCcw size={16} />
              Create another quiz
            </Link>

          ) : (

            <Link
              href="/join"
              className="btn btn-primary flex flex-1 items-center justify-center gap-2"
            >
              <RotateCcw size={16} />
              Play again
            </Link>

          )}

        </div>

      </section>

    </main>
  );
}


/* ==================================================
   STAT CARD
================================================== */

function StatCard({
  icon,
  label,
  value,
  className = "",
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  className?: string;
}) {
  return (
    <div
      className={`
        rounded-2xl
        border
        border-[var(--border)]
        bg-[var(--surface)]
        p-4
        ${className}
      `}
    >

      <div className="flex items-center gap-2 text-[var(--muted)]">
        {icon}

        <span className="text-[10px] font-semibold uppercase tracking-wider">
          {label}
        </span>
      </div>

      <p className="mt-3 text-2xl font-semibold">
        {value.toLocaleString()}
      </p>

    </div>
  );
}