"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { getPlayerId, setPlayerName } from "@/lib/player";

export default function JoinPage() {
  const router = useRouter();

  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  function handleContinue() {
    const cleanCode =
      code.trim().toUpperCase();

    const cleanName =
      name.trim();

    if (!cleanCode || !cleanName) {
      return;
    }

    setPlayerName(cleanName);

    /*
     * Mint the identity here so the lobby, the quiz and the
     * results page all talk about the same player.
     */
    getPlayerId();

    router.push(
      `/lobby/${cleanCode}?name=${encodeURIComponent(
        cleanName
      )}`
    );
  }

  return (
    <main className="page-texture">
      <nav className="navbar">
        <div className="navbar-inner">
          <Link href="/" className="logo">
            <span className="logo-mark">J</span>
            Jigyasa
          </Link>
        </div>
      </nav>

      <section className="center-page">
        <div className="form-card">
          <div className="form-kicker">
            Join a room
          </div>

          <h1 className="form-title">
            Ready?
          </h1>

          <p className="form-description">
            Enter the code your host gave
            you. Then pick a name and
            jump in.
          </p>

          <div className="form-field">
            <label className="form-label">
              Quiz code
            </label>

            <input
              className="input code-input"
              value={code}
              maxLength={6}
              placeholder="ABC123"
              onChange={(event) =>
                setCode(
                  event.target.value
                    .replace(
                      /[^a-zA-Z0-9]/g,
                      ""
                    )
                    .toUpperCase()
                )
              }
            />
          </div>

          <div className="form-field">
            <label className="form-label">
              Your name
            </label>

            <input
              className="input"
              value={name}
              maxLength={24}
              placeholder="What should we call you?"
              onChange={(event) =>
                setName(
                  event.target.value
                )
              }
              onKeyDown={(event) => {
                if (
                  event.key === "Enter"
                ) {
                  handleContinue();
                }
              }}
            />
          </div>

          <button
            className="btn btn-primary form-submit"
            onClick={handleContinue}
            disabled={
              !code.trim() ||
              !name.trim()
            }
          >
            Enter lobby →
          </button>
        </div>
      </section>
    </main>
  );
}