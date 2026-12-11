const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pdfParse = require('pdf-parse');
const Redis = require('ioredis');
const { Pinecone } = require('@pinecone-database/pinecone');
const { config } = require('./config');

// ==========================================
// 1. Validation & Business Logic Helpers
// ==========================================

function validateEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function validatePassword(password) {
  return typeof password === 'string' && password.length >= 6;
}

function validateNoteInput({ title, content }) {
  if (typeof title !== 'string' || title.trim().length === 0) {
    return { valid: false, message: 'Note title is required.' };
  }
  if (typeof content !== 'string' || content.trim().length === 0) {
    return { valid: false, message: 'Note content is required.' };
  }
  return { valid: true };
}

function validateQuizResponse(questions) {
  if (!Array.isArray(questions) || questions.length !== 5) {
    return { valid: false, message: 'Quiz must contain exactly 5 questions.' };
  }

  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    if (!q || typeof q.question !== 'string' || !q.question.trim()) {
      return { valid: false, message: `Question ${i + 1} text is invalid.` };
    }
    if (!Array.isArray(q.options) || q.options.length !== 4) {
      return { valid: false, message: `Question ${i + 1} must have exactly 4 options.` };
    }
    if (q.options.some((opt) => typeof opt !== 'string' || !opt.trim())) {
      return { valid: false, message: `Question ${i + 1} has an empty option.` };
    }
    if (typeof q.correctAnswer !== 'string' || !q.options.includes(q.correctAnswer)) {
      return {
        valid: false,
        message: `Question ${i + 1} correctAnswer must match one of the 4 options.`,
      };
    }
    if (typeof q.explanation !== 'string' || !q.explanation.trim()) {
      return { valid: false, message: `Question ${i + 1} must include an explanation.` };
    }
  }

  return { valid: true };
}

function calculateQuizScore(questions, selectedAnswers) {
  if (!Array.isArray(questions) || questions.length === 0) {
    throw new Error('Questions array is required to calculate score.');
  }

  let score = 0;
  const detailedAnswers = questions.map((q, index) => {
    const selectedAnswer =
      selectedAnswers && typeof selectedAnswers[index] === 'string'
        ? selectedAnswers[index]
        : '';
    const isCorrect = selectedAnswer === q.correctAnswer;
    if (isCorrect) score += 1;

    return {
      question: q.question,
      options: q.options,
      selectedAnswer: selectedAnswer || 'Not answered',
      correctAnswer: q.correctAnswer,
      isCorrect,
      explanation: q.explanation || '',
    };
  });

  return {
    score,
    totalQuestions: questions.length,
    answers: detailedAnswers,
  };
}

// ==========================================
// 2. Authentication Helpers
// ==========================================

async function hashPassword(password) {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

async function verifyPassword(password, hashedPassword) {
  return bcrypt.compare(password, hashedPassword);
}

function generateToken(user) {
  if (!config.jwtSecret) {
    throw new Error('JWT_SECRET is not configured.');
  }
  return jwt.sign(
    {
      userId: user._id ? user._id.toString() : user.id,
      email: user.email,
      name: user.name,
    },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

// ==========================================
// 3. Text Extraction & Chunking
// ==========================================

async function extractTextFromFile(file) {
  if (!file || !file.buffer) {
    throw new Error('Uploaded file buffer is missing.');
  }

  const ext = file.originalname.split('.').pop().toLowerCase();
  let text = '';

  if (ext === 'txt' || file.mimetype === 'text/plain') {
    text = file.buffer.toString('utf-8');
  } else if (ext === 'pdf' || file.mimetype === 'application/pdf') {
    const parsed = await pdfParse(file.buffer);
    text = parsed.text || '';
  } else {
    throw new Error('Unsupported file type. Only PDF and TXT files are allowed.');
  }

  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    throw new Error('No readable text could be extracted from the uploaded file.');
  }

  return cleaned;
}

function chunkText(text, chunkSize = 800, overlap = 150) {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= chunkSize) return [cleaned];

  const chunks = [];
  let start = 0;
  while (start < cleaned.length) {
    const end = Math.min(start + chunkSize, cleaned.length);
    chunks.push(cleaned.slice(start, end).trim());
    if (end === cleaned.length) break;
    start = end - overlap;
  }
  return chunks;
}

// ==========================================
// 4. Redis Caching & Rate Limiting (with Fallback)
// ==========================================

let redisClient = null;
let redisAvailable = false;
const memoryRateLimits = new Map();

function initRedis() {
  if (!config.redisUrl || config.nodeEnv === 'test') {
    return null;
  }
  if (redisClient) return redisClient;

  try {
    redisClient = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 5000,
      retryStrategy(times) {
        if (times > 3) {
          redisAvailable = false;
          return null;
        }
        return Math.min(times * 500, 2000);
      },
    });

    redisClient.on('ready', () => {
      redisAvailable = true;
      console.log('Connected to Redis');
    });

    redisClient.on('error', (err) => {
      redisAvailable = false;
      if (config.nodeEnv !== 'test') {
        console.warn('Redis unavailable, using fallback:', err.message);
      }
    });

    redisClient.on('end', () => {
      redisAvailable = false;
    });
  } catch (err) {
    redisAvailable = false;
    redisClient = null;
  }

  return redisClient;
}

function getRedisClient() {
  if (!redisClient && config.redisUrl && config.nodeEnv !== 'test') {
    initRedis();
  }
  return redisClient && redisAvailable ? redisClient : null;
}

async function getCache(key) {
  const client = getRedisClient();
  if (!client) return null;
  try {
    const data = await client.get(key);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

async function setCache(key, value, ttlSeconds = 300) {
  const client = getRedisClient();
  if (!client) return false;
  try {
    await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    return true;
  } catch {
    return false;
  }
}

async function deleteCache(key) {
  const client = getRedisClient();
  if (!client) return false;
  try {
    await client.del(key);
    return true;
  } catch {
    return false;
  }
}

async function invalidateUserMaterialCache(userId) {
  await deleteCache(`materials:user:${userId}:list`);
  await deleteCache(`materials:user:${userId}:version`);
}

async function getUserMaterialVersion(userId) {
  const client = getRedisClient();
  if (!client) return '0';
  try {
    const v = await client.get(`materials:user:${userId}:version`);
    return v || '0';
  } catch {
    return '0';
  }
}

async function bumpUserMaterialVersion(userId) {
  await deleteCache(`materials:user:${userId}:list`);
  const client = getRedisClient();
  if (!client) return;
  try {
    await client.incr(`materials:user:${userId}:version`);
  } catch {
    // Graceful fallback
  }
}

async function checkRateLimit(userId, limit = 20, windowSeconds = 60) {
  const key = `ratelimit:ai:${userId}`;
  const client = getRedisClient();

  if (client) {
    try {
      const count = await client.incr(key);
      if (count === 1) {
        await client.expire(key, windowSeconds);
      }
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
      };
    } catch {
      // Fall through to in-memory fallback
    }
  }

  const now = Date.now();
  const entry = memoryRateLimits.get(key);
  if (!entry || now > entry.resetAt) {
    memoryRateLimits.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { allowed: true, remaining: limit - 1 };
  }

  entry.count += 1;
  return {
    allowed: entry.count <= limit,
    remaining: Math.max(0, limit - entry.count),
  };
}

function hashText(input) {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 16);
}

// ==========================================
// 5. Gemini AI & Pinecone RAG Services
// ==========================================

function withTimeout(promise, ms = 25000, label = 'External service') {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms.`)), ms)
    ),
  ]);
}

async function callOllama(endpoint, payload, timeoutMs = 45000, label = 'Ollama API') {
  if (!config.ollamaBaseUrl) {
    const err = new Error('OLLAMA_BASE_URL is not configured.');
    err.statusCode = 503;
    throw err;
  }

  let response;
  try {
    response = await withTimeout(
      fetch(`${config.ollamaBaseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
      timeoutMs,
      label
    );
  } catch (err) {
    const wrapped = new Error(`${label} is unavailable: ${err.message}`);
    wrapped.statusCode = 503;
    throw wrapped;
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const err = new Error(`${label} returned status ${response.status}: ${errText || response.statusText}`);
    err.statusCode = 503;
    throw err;
  }

  return response.json();
}

function getPineconeIndex() {
  if (!config.pineconeApiKey || !config.pineconeIndex) {
    const err = new Error('Pinecone credentials are not configured.');
    err.statusCode = 503;
    throw err;
  }
  const pc = new Pinecone({ apiKey: config.pineconeApiKey });
  return pc.index(config.pineconeIndex);
}

async function generateEmbedding(text) {
  const data = await callOllama(
    '/api/embed',
    {
      model: config.ollamaEmbedModel,
      input: text,
    },
    30000,
    'Ollama Embedding API'
  );

  const values = data?.embeddings?.[0];
  if (!Array.isArray(values) || values.length === 0) {
    const err = new Error('Failed to generate embedding from Ollama.');
    err.statusCode = 503;
    throw err;
  }
  return values;
}

async function upsertMaterialChunks({ userId, materialId, fileName, chunks }) {
  const index = getPineconeIndex();
  const vectors = [];

  for (let i = 0; i < chunks.length; i += 1) {
    const embedding = await generateEmbedding(chunks[i]);
    vectors.push({
      id: `${materialId}_chunk_${i}`,
      values: embedding,
      metadata: {
        userId: userId.toString(),
        materialId: materialId.toString(),
        fileName,
        chunkIndex: i,
        text: chunks[i],
      },
    });
  }

  if (vectors.length > 0) {
    await withTimeout(index.upsert(vectors), 25000, 'Pinecone Upsert');
  }
  return vectors.length;
}

async function deleteMaterialVectors(materialId, chunkCount) {
  if (!config.pineconeApiKey || !config.pineconeIndex || !chunkCount) return;
  try {
    const index = getPineconeIndex();
    const ids = Array.from({ length: chunkCount }, (_, i) => `${materialId}_chunk_${i}`);
    await withTimeout(index.deleteMany(ids), 15000, 'Pinecone Delete');
  } catch (err) {
    console.warn('Could not delete vectors from Pinecone:', err.message);
  }
}

async function queryRelevantChunks({ userId, materialId, question, topK = 5 }) {
  const index = getPineconeIndex();
  const questionEmbedding = await generateEmbedding(question);

  const filter = materialId
    ? { userId: userId.toString(), materialId: materialId.toString() }
    : { userId: userId.toString() };

  const queryResponse = await withTimeout(
    index.query({
      vector: questionEmbedding,
      topK,
      filter,
      includeMetadata: true,
    }),
    20000,
    'Pinecone Query'
  );

  const matches = queryResponse?.matches || [];
  return matches
    .filter((m) => m.metadata && typeof m.metadata.text === 'string')
    .map((m) => ({
      text: m.metadata.text,
      fileName: m.metadata.fileName || 'Study Material',
      score: m.score || 0,
    }));
}

async function answerQuestionWithRAG({ userId, materialId, question }) {
  const relevantChunks = await queryRelevantChunks({ userId, materialId, question, topK: 5 });

  if (relevantChunks.length === 0) {
    return {
      answer:
        'I could not find relevant information in your uploaded study materials to answer this question.',
      sources: [],
    };
  }

  const contextBlock = relevantChunks
    .map((c, idx) => `[Source ${idx + 1}: ${c.fileName}]\n${c.text}`)
    .join('\n\n---\n\n');

  const prompt = `You are an AI Study Assistant. Answer the student's question using ONLY the provided study material context below.
Rules:
1. Base your answer strictly on the provided context.
2. Do NOT invent or assume facts that are not in the context.
3. If the context does not contain enough information to answer the question, clearly state: "Your uploaded study material does not contain enough information to answer this question."
4. Keep the explanation clear, accurate, and student-friendly.

STUDY MATERIAL CONTEXT:
${contextBlock}

STUDENT QUESTION:
${question}`;

  const data = await callOllama(
    '/api/generate',
    {
      model: config.ollamaChatModel,
      prompt,
      stream: false,
    },
    60000,
    'Ollama Generate API'
  );

  const answer = data?.response?.trim();
  if (!answer) {
    throw new Error('Ollama returned an empty response.');
  }

  const uniqueSources = [...new Set(relevantChunks.map((c) => c.fileName))];
  return {
    answer,
    sources: uniqueSources,
  };
}

async function generateQuizFromText(materialText) {
  const truncatedText = materialText.slice(0, 10000);
  const prompt = `You are an AI Study Assistant. Based strictly on the following study material, generate exactly 5 multiple-choice questions to test a student's understanding.

Return ONLY a valid JSON object with a "questions" array of 5 items. Each item must have this exact structure:
{
  "question": "Question text here?",
  "options": ["Option A", "Option B", "Option C", "Option D"],
  "correctAnswer": "Exact string matching one of the 4 options",
  "explanation": "Brief explanation based on the study material."
}

Example format:
{
  "questions": [
    {
      "question": "...",
      "options": ["...", "...", "...", "..."],
      "correctAnswer": "...",
      "explanation": "..."
    }
  ]
}

STUDY MATERIAL:
${truncatedText}`;

  const data = await callOllama(
    '/api/generate',
    {
      model: config.ollamaChatModel,
      prompt,
      stream: false,
      format: 'json',
    },
    90000,
    'Ollama Quiz Generation'
  );

  const rawText = data?.response?.trim();
  if (!rawText) {
    throw new Error('Ollama returned an empty quiz response.');
  }

  const cleanedJson = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleanedJson);
  } catch {
    throw new Error('AI returned an invalid JSON format for the quiz.');
  }

  const questions = Array.isArray(parsed)
    ? parsed
    : parsed?.questions || parsed?.quiz || Object.values(parsed || {}).find(Array.isArray);

  const validation = validateQuizResponse(questions);
  if (!validation.valid) {
    throw new Error(`AI quiz validation failed: ${validation.message}`);
  }

  return questions;
}

module.exports = {
  validateEmail,
  validatePassword,
  validateNoteInput,
  validateQuizResponse,
  calculateQuizScore,
  hashPassword,
  verifyPassword,
  generateToken,
  extractTextFromFile,
  chunkText,
  initRedis,
  getCache,
  setCache,
  deleteCache,
  invalidateUserMaterialCache,
  getUserMaterialVersion,
  bumpUserMaterialVersion,
  checkRateLimit,
  hashText,
  generateEmbedding,
  upsertMaterialChunks,
  deleteMaterialVectors,
  queryRelevantChunks,
  answerQuestionWithRAG,
  generateQuizFromText,
};
