# Jigyasa

> A modern quiz and learning platform built to make learning more interactive, competitive, and engaging.

Jigyasa is a full-stack quiz platform where users can explore quizzes, attempt questions, track their performance, and compete through an interactive interface.

## ✨ Features

* 🎯 Interactive quizzes
* 🧠 Multiple-choice questions
* 📊 Score and performance tracking
* 🏆 Results and leaderboard experience
* 🔐 User authentication
* ⚡ Fast and responsive frontend
* 🌐 REST API powered backend
* 📱 Responsive UI
* 🔒 Environment-based configuration

## 🏗️ Project Structure

```text
Jigyasaso/
│
├── client/          # Frontend application
│
├── server/          # Backend / API
│
├── .gitignore
└── README.md
```

## 🛠️ Tech Stack

### Frontend

* Next.js
* React
* TypeScript
* Tailwind CSS
* JavaScript / TypeScript ecosystem

### Backend

* Node.js
* Express.js
* REST API
* Database integration

### Deployment

* Frontend → Vercel
* Backend → Render

## 🚀 Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/techyfatcat/Jigyasaso.git
cd Jigyasaso
```

### 2. Install frontend dependencies

```bash
cd client
npm install
```

### 3. Install backend dependencies

Open another terminal:

```bash
cd server
npm install
```

## 🔐 Environment Variables

Create the required environment files locally.

### Client

```env
NEXT_PUBLIC_API_URL=http://localhost:5000
```

Use the actual variables required by the client application.

### Server

Add the environment variables required by the backend:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/jigyasa
CLIENT_URL=http://localhost:3000
```

Do not commit `.env` files to GitHub.

## ▶️ Running Locally

### Start the backend

```bash
cd server
npm run dev
```

### Start the frontend

In another terminal:

```bash
cd client
npm run dev
```

The frontend will normally be available at:

```text
http://localhost:3000
```

and the backend at:

```text
http://localhost:5000
```

## 🌍 Deployment

### Frontend

The frontend is deployed using Vercel.

Set the Vercel project root directory to:

```text
client
```

### Backend

The backend is deployed using Render.

Set the Render root directory to:

```text
server
```

## 🔗 Repository

GitHub:

https://github.com/techyfatcat/Jigyasaso

## 📌 Development

This project is actively developed and may evolve as new features and improvements are added.

## 📄 License

This project is intended for educational and development purposes.
