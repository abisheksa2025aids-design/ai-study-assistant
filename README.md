# AI Study Assistant

A full-stack **AI Study Assistant** web application that helps students study more effectively using artificial intelligence. Students can manage personal study notes, upload PDF/TXT study materials, ask context-grounded questions via **Retrieval-Augmented Generation (RAG)**, and generate multiple-choice quizzes with score tracking.

---

## Main Features

1. **User Authentication & Authorization**
   - Registration and login with `bcrypt` password hashing and JWT tokens.
   - Protected API routes and strict per-user data isolation.
2. **Study Notes Management**
   - Full CRUD operations (create, view, edit, delete) for personal study notes.
3. **Study Material Upload & Indexing**
   - Upload PDF and TXT files (validated by file type and 5MB size limit).
   - Automatic text extraction, overlapping chunking, Gemini embeddings, and Pinecone vector storage.
4. **AI Question & Answer (RAG)**
   - Semantic search over the student's uploaded materials using Pinecone and Google Gemini.
   - Grounded answers that explicitly inform the student when the material does not contain the answer.
5. **AI Quiz Generator & History**
   - Generates 5 multiple-choice questions (4 options each, 1 correct answer, with explanations).
   - Evaluates answers, saves scores to MongoDB, and displays past quiz history.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React, Vite, JavaScript, CSS, Axios, React Router |
| **Backend** | Node.js, Express.js, REST API, Multer, `pdf-parse` |
| **Database** | MongoDB Atlas, Mongoose |
| **AI & Vector DB** | Google Gemini API (`@google/genai`), Gemini Embeddings (`gemini-embedding-001`), Pinecone |
| **Caching & Rate Limiting** | Redis / Upstash Redis (`ioredis`) with graceful in-memory fallback |
| **Security** | JWT, `bcryptjs`, Helmet, CORS, input & file validation |
| **Testing** | Jest, Supertest |
| **DevOps & Deployment** | Docker, GitHub Actions, Vercel (Frontend), Render (Backend) |

---

## High-Level System Architecture

```mermaid
flowchart LR
    User["Student Browser (React + Vite)"] -->|HTTPS / REST + JWT| API["Express.js Backend (Render)"]
    API -->|CRUD & Scores| Mongo["MongoDB Atlas"]
    API -->|Cache & Rate Limit| Redis["Upstash Redis"]
    API -->|Embeddings & LLM| Gemini["Google Gemini API"]
    API -->|Vector Upsert & Search| Pinecone["Pinecone Vector DB"]
```

---

## Database Schema (MongoDB)

- **Users**
  - `_id` (ObjectId)
  - `name` (String, required)
  - `email` (String, unique, lowercase, required)
  - `password` (String, bcrypt-hashed, required)
  - `createdAt` (Date)
- **Notes**
  - `_id` (ObjectId)
  - `userId` (ObjectId, ref `User`, indexed)
  - `title` (String, required)
  - `content` (String, required)
  - `createdAt`, `updatedAt` (Timestamps)
- **StudyMaterials**
  - `_id` (ObjectId)
  - `userId` (ObjectId, ref `User`, indexed)
  - `fileName` (String, required)
  - `fileType` (`pdf` | `txt`, required)
  - `fileSize` (Number)
  - `chunkCount` (Number)
  - `extractedText` (String, required)
  - `createdAt` (Date)
- **QuizScores**
  - `_id` (ObjectId)
  - `userId` (ObjectId, ref `User`, indexed)
  - `materialId` (ObjectId, ref `StudyMaterial`, indexed)
  - `score` (Number, required)
  - `totalQuestions` (Number, required)
  - `answers` (Array of `{ question, options, selectedAnswer, correctAnswer, isCorrect, explanation }`)
  - `createdAt` (Date)

---

## API Flow Diagram

```mermaid
sequenceDiagram
    participant C as React Client
    participant S as Express API
    participant R as Redis Cache
    participant M as MongoDB
    participant P as Pinecone
    participant G as Gemini API

    C->>S: POST /api/auth/login
    S->>M: Verify user & bcrypt password
    S-->>C: Return JWT Token

    C->>S: POST /api/materials/upload (PDF/TXT + JWT)
    S->>S: Extract & chunk text
    S->>G: Generate embeddings
    S->>P: Upsert vectors (scoped by userId & materialId)
    S->>M: Save StudyMaterial metadata
    S->>R: Invalidate user material cache & bump version
    S-->>C: 201 Created

    C->>S: POST /api/ai/ask (question + JWT)
    S->>R: Check rate limit & AI response cache
    alt Cache Miss
        S->>G: Embed question
        S->>P: Query top-K chunks (filter: userId)
        S->>G: Generate grounded answer from chunks
        S->>R: Store response (TTL 300s)
    end
    S-->>C: 200 OK (answer + sources)
```

---

## RAG Workflow

1. Student uploads a PDF or TXT study material.
2. Backend validates file type and size (max 5MB) and extracts text (`pdf-parse` or UTF-8).
3. Text is split into overlapping chunks (`800` chars with `150` chars overlap).
4. Gemini (`gemini-embedding-001`) generates 768-dimensional vector embeddings for each chunk.
5. Vectors are upserted into Pinecone with metadata `{ userId, materialId, fileName, chunkIndex, text }`.
6. When the student asks a question, the question is embedded and matched against Pinecone using a strict `userId` metadata filter.
7. Retrieved chunks are sent to Gemini (`gemini-2.5-flash`) with instructions to answer strictly from the retrieved context and clearly state if the material does not contain the answer.

---

## Redis Caching & Rate-Limiting Strategy

- **Material Metadata Caching:** `GET /api/materials` caches per-user material lists under `materials:user:<userId>:list` with a **300-second (5-minute) TTL**.
- **AI Response Caching:** `POST /api/ai/ask` caches answers under `ai:ask:user:<userId>:mat:<materialId|all>:v<version>:q:<hash>` with a **300-second TTL**.
- **Cache Invalidation:** Uploading or deleting a study material deletes the user's material list cache and increments `materials:user:<userId>:version`, ensuring stale answers are never served.
- **Rate Limiting:** AI endpoints (`/api/ai/ask` and `/api/ai/generate-quiz`) are rate-limited to **20 requests per 60 seconds per user** using Redis `INCR` + `EXPIRE`.
- **Graceful Fallback:** If Redis is unavailable or unconfigured, caching is bypassed and rate limiting falls back to an in-memory map so the application continues running without crashing.

---

## Folder Structure

```text
ai-study-assistant/
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   │   ├── AskPage.jsx
│   │   │   ├── DashboardPage.jsx
│   │   │   ├── LoginPage.jsx
│   │   │   ├── MaterialsPage.jsx
│   │   │   ├── NotesPage.jsx
│   │   │   ├── QuizHistoryPage.jsx
│   │   │   ├── QuizPage.jsx
│   │   │   └── RegisterPage.jsx
│   │   ├── api.js
│   │   ├── App.css
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vercel.json
├── backend/
│   ├── src/
│   │   ├── app.js
│   │   ├── config.js
│   │   ├── controllers.js
│   │   ├── middleware.js
│   │   ├── models.js
│   │   ├── routes.js
│   │   ├── server.js
│   │   └── services.js
│   ├── tests/
│   │   ├── api.test.js
│   │   └── logic.test.js
│   ├── .dockerignore
│   ├── .env.example
│   ├── Dockerfile
│   └── package.json
├── .github/
│   └── workflows/
│       └── ci.yml
├── .gitignore
└── README.md
```

---

## Installation & Environment Setup

### 1. Install Dependencies

```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` in both `backend/` and `frontend/` (never commit `.env` files).

**Backend (`backend/.env`)**
- `PORT` — Express server port (default `5000`)
- `MONGODB_URI` — MongoDB Atlas connection string
- `JWT_SECRET` — Secret key for signing JWT tokens
- `GEMINI_API_KEY` — Google Gemini API key
- `PINECONE_API_KEY` — Pinecone API key
- `PINECONE_INDEX` — Pinecone index name (e.g., `ai-study-assistant`)
- `REDIS_URL` — Upstash Redis or local Redis URL
- `CLIENT_URL` — Allowed frontend origin for CORS (e.g., `http://localhost:5173`)

**Frontend (`frontend/.env`)**
- `VITE_API_URL` — Backend API base URL (e.g., `http://localhost:5000/api`)

---

## Running Locally

```bash
# Terminal 1: Start Backend
cd backend
npm run dev

# Terminal 2: Start Frontend
cd frontend
npm run dev
```

---

## Running Automated Tests

All external services (Gemini, Pinecone, Redis, MongoDB models) are mocked in tests so no external credentials are required.

```bash
cd backend
npm test
```

---

## Building the Backend Docker Image

```bash
docker build -t ai-study-assistant-server ./backend
docker run -p 5000:5000 --env-file ./backend/.env ai-study-assistant-server
```

---

## GitHub Actions CI/CD

The workflow in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs automatically on every push or pull request to `main`:
1. Installs backend dependencies and runs `npm test` (Jest + Supertest).
2. Installs frontend dependencies and runs `npm run build` (Vite).
3. Builds the backend Docker image.
4. Fails the pipeline if any step fails, preventing broken builds from being deployed.

---

## Deployment Instructions

### Backend — Render
1. Create a new **Web Service** on [Render](https://render.com) connected to your GitHub repository.
2. Set **Root Directory** to `backend`.
3. Set **Build Command** to `npm install`.
4. Set **Start Command** to `npm start`.
5. Add environment variables (`MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `PINECONE_API_KEY`, `PINECONE_INDEX`, `REDIS_URL`, `CLIENT_URL`).

### Frontend — Vercel
1. Import the GitHub repository in [Vercel](https://vercel.com).
2. Set **Root Directory** to `frontend`.
3. Set **Build Command** to `npm run build` and **Output Directory** to `dist`.
4. Add environment variable `VITE_API_URL` pointing to your Render backend URL (e.g., `https://your-backend.onrender.com/api`).
5. Update `CLIENT_URL` in Render to match your Vercel URL.

### Deployment URLs
- **Frontend (Vercel):** _Pending deployment_
- **Backend (Render):** _Pending deployment_
