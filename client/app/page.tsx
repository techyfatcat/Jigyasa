"use client";

import Link from "next/link";
import { motion } from "motion/react";

export default function Home() {
  return (
    <main className="page-texture">
      <nav className="navbar">
        <div className="navbar-inner">
          <Link href="/" className="logo">
            <span className="logo-mark">J</span>
            Jigyasa
          </Link>

          <div className="nav-links">
            <Link href="/join">Join</Link>
            <Link href="/host/create">Host</Link>
            <Link href="/host/create">
              Quizzes
            </Link>
          </div>

          <div className="nav-pill">
            ✦
          </div>
        </div>
      </nav>

      <section className="hero">
        <div className="hero-grid">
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
              duration: 0.6,
            }}
          >
           

            <h1 className="hero-title">
              <span>Think.</span>
              <span>
                Answer.
              </span>
              <span className="highlight">
                Jigyasa.
              </span>
            </h1>

            <p className="hero-copy">
              A fast little quiz room for
              curious people, competitive
              friends, and everyone who
              thinks they know the answer.
            </p>

            <div className="hero-actions">
              <Link
                href="/join"
                className="btn btn-primary"
              >
                Join a quiz →
              </Link>

              <Link
                href="/host/create"
                className="btn btn-secondary"
              >
                Host one
              </Link>
            </div>
          </motion.div>

          <motion.div
            className="hero-art"
            initial={{
              opacity: 0,
              scale: 0.9,
              rotate: 3,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              rotate: 0,
            }}
            transition={{
              duration: 0.7,
              delay: 0.15,
            }}
          >
            <div className="art-card">
              <div className="doodle one">
                ✦
              </div>

              <div className="doodle two">
                +
              </div>

              <div className="question-float">
                ?
              </div>

              <div className="mascot">
                <div className="mascot-face">
                  <span className="eye" />
                  <span className="eye" />
                </div>

                <div className="mascot-mouth" />
              </div>

              <div className="code-floating">
                ROOM CODE&nbsp;&nbsp;
                <strong>JGY24</strong>
              </div>
            </div>
          </motion.div>
        </div>
      </section>
    </main>
  );
}