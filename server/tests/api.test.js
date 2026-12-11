process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret';

const request = require('supertest');

// Mock Mongoose models with in-memory stores
const mockUsers = [];
const mockNotes = [];
const mockMaterials = [];
const mockScores = [];

let idCounter = 1;
const nextId = () => `507f1f77bcf86cd7994390${String(idCounter++).padStart(2, '0')}`;

jest.mock('../src/models', () => {
  const User = {
    findOne: jest.fn(async ({ email }) => mockUsers.find((u) => u.email === email) || null),
    create: jest.fn(async (data) => {
      const doc = { _id: nextId(), ...data, createdAt: new Date() };
      mockUsers.push(doc);
      return doc;
    }),
  };

  const Note = {
    create: jest.fn(async (data) => {
      const doc = {
        _id: nextId(),
        ...data,
        createdAt: new Date(),
        updatedAt: new Date(),
        save: async function save() {
          this.updatedAt = new Date();
          return this;
        },
      };
      mockNotes.push(doc);
      return doc;
    }),
    find: jest.fn(({ userId }) => ({
      sort: jest.fn(async () => mockNotes.filter((n) => n.userId.toString() === userId.toString())),
    })),
    findById: jest.fn(async (id) => mockNotes.find((n) => n._id.toString() === id.toString()) || null),
    deleteOne: jest.fn(async ({ _id }) => {
      const idx = mockNotes.findIndex((n) => n._id.toString() === _id.toString());
      if (idx !== -1) mockNotes.splice(idx, 1);
      return { deletedCount: idx !== -1 ? 1 : 0 };
    }),
  };

  const StudyMaterial = {
    create: jest.fn(async (data) => {
      const doc = { _id: nextId(), ...data, createdAt: new Date() };
      mockMaterials.push(doc);
      return doc;
    }),
    find: jest.fn(({ userId }) => ({
      select: jest.fn(() => ({
        sort: jest.fn(async () =>
          mockMaterials.filter((m) => m.userId.toString() === userId.toString())
        ),
      })),
    })),
    findById: jest.fn(
      async (id) => mockMaterials.find((m) => m._id.toString() === id.toString()) || null
    ),
    countDocuments: jest.fn(
      async ({ userId }) =>
        mockMaterials.filter((m) => m.userId.toString() === userId.toString()).length
    ),
    deleteOne: jest.fn(async ({ _id }) => {
      const idx = mockMaterials.findIndex((m) => m._id.toString() === _id.toString());
      if (idx !== -1) mockMaterials.splice(idx, 1);
      return { deletedCount: idx !== -1 ? 1 : 0 };
    }),
  };

  const QuizScore = {
    create: jest.fn(async (data) => {
      const doc = { _id: nextId(), ...data, createdAt: new Date() };
      mockScores.push(doc);
      return doc;
    }),
    find: jest.fn(({ userId }) => ({
      populate: jest.fn(() => ({
        sort: jest.fn(async () =>
          mockScores.filter((s) => s.userId.toString() === userId.toString())
        ),
      })),
    })),
  };

  return { User, Note, StudyMaterial, QuizScore };
});

// Mock external AI & Pinecone services while preserving pure logic
jest.mock('../src/services', () => {
  const actual = jest.requireActual('../src/services');
  return {
    ...actual,
    upsertMaterialChunks: jest.fn(async ({ chunks }) => chunks.length),
    deleteMaterialVectors: jest.fn(async () => {}),
    answerQuestionWithRAG: jest.fn(async () => ({
      answer: 'A deadlock occurs when processes wait indefinitely for resources.',
      sources: ['os-notes.txt'],
    })),
    generateQuizFromText: jest.fn(async () =>
      Array.from({ length: 5 }, (_, i) => ({
        question: `Sample Question ${i + 1}?`,
        options: ['Option A', 'Option B', 'Option C', 'Option D'],
        correctAnswer: 'Option A',
        explanation: 'Option A is correct based on the study material.',
      }))
    ),
  };
});

const app = require('../src/app');
const services = require('../src/services');

describe('AI Study Assistant API Tests', () => {
  let user1Token;
  let user2Token;
  let user1NoteId;
  let user1MaterialId;

  beforeAll(async () => {
    mockUsers.length = 0;
    mockNotes.length = 0;
    mockMaterials.length = 0;
    mockScores.length = 0;
  });

  describe('Health Check', () => {
    it('GET /api/health returns 200 ok', async () => {
      const res = await request(app).get('/api/health');
      expect(res.statusCode).toBe(200);
      expect(res.body.status).toBe('ok');
    });
  });

  describe('Authentication', () => {
    it('registers a new user successfully', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Alice Student',
        email: 'alice@example.com',
        password: 'password123',
      });

      expect(res.statusCode).toBe(201);
      expect(res.body.token).toBeDefined();
      expect(res.body.user.email).toBe('alice@example.com');
      user1Token = res.body.token;
    });

    it('rejects invalid registration input', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'A',
        email: 'not-an-email',
        password: '123',
      });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toBeDefined();
    });

    it('logs in an existing user successfully', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'alice@example.com',
        password: 'password123',
      });

      expect(res.statusCode).toBe(200);
      expect(res.body.token).toBeDefined();
    });

    it('rejects invalid login credentials', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'alice@example.com',
        password: 'wrongpassword',
      });

      expect(res.statusCode).toBe(401);
      expect(res.body.error).toMatch(/Invalid email or password/i);
    });

    it('registers a second user for isolation tests', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Bob Student',
        email: 'bob@example.com',
        password: 'password123',
      });
      expect(res.statusCode).toBe(201);
      user2Token = res.body.token;
    });
  });

  describe('Protected Routes & Notes CRUD', () => {
    it('blocks unauthenticated access to protected routes', async () => {
      const res = await request(app).get('/api/notes');
      expect(res.statusCode).toBe(401);
    });

    it('creates a note for authenticated user', async () => {
      const res = await request(app)
        .post('/api/notes')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ title: 'DBMS Indexing', content: 'B+ Trees are balanced.' });

      expect(res.statusCode).toBe(201);
      expect(res.body.note.title).toBe('DBMS Indexing');
      user1NoteId = res.body.note._id;
    });

    it('updates own note successfully', async () => {
      const res = await request(app)
        .put(`/api/notes/${user1NoteId}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ title: 'DBMS Indexing Updated', content: 'B+ Trees and Hash Indexes.' });

      expect(res.statusCode).toBe(200);
      expect(res.body.note.title).toBe('DBMS Indexing Updated');
    });

    it("prevents another user from updating or deleting user1's note", async () => {
      const putRes = await request(app)
        .put(`/api/notes/${user1NoteId}`)
        .set('Authorization', `Bearer ${user2Token}`)
        .send({ title: 'Hacked', content: 'Hacked' });
      expect(putRes.statusCode).toBe(403);

      const delRes = await request(app)
        .delete(`/api/notes/${user1NoteId}`)
        .set('Authorization', `Bearer ${user2Token}`);
      expect(delRes.statusCode).toBe(403);
    });

    it('deletes own note successfully', async () => {
      const res = await request(app)
        .delete(`/api/notes/${user1NoteId}`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(res.statusCode).toBe(200);
    });
  });

  describe('Study Materials Upload & AI Endpoints', () => {
    it('returns 400 when asking a question with no uploaded materials', async () => {
      const res = await request(app)
        .post('/api/ai/ask')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ question: 'What is a deadlock?' });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/upload at least one study material/i);
    });

    it('rejects invalid file types on upload', async () => {
      const res = await request(app)
        .post('/api/materials/upload')
        .set('Authorization', `Bearer ${user1Token}`)
        .attach('file', Buffer.from('not a pdf or txt'), {
          filename: 'malware.exe',
          contentType: 'application/octet-stream',
        });

      expect(res.statusCode).toBe(400);
      expect(res.body.error).toMatch(/Invalid file type/i);
    });

    it('uploads a valid TXT study material', async () => {
      const res = await request(app)
        .post('/api/materials/upload')
        .set('Authorization', `Bearer ${user1Token}`)
        .attach('file', Buffer.from('Deadlock occurs when processes wait for resources.'), {
          filename: 'os-notes.txt',
          contentType: 'text/plain',
        });

      expect(res.statusCode).toBe(201);
      expect(res.body.material.fileName).toBe('os-notes.txt');
      user1MaterialId = res.body.material._id;
    });

    it('answers a question using RAG', async () => {
      const res = await request(app)
        .post('/api/ai/ask')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ question: 'What is a deadlock?', materialId: user1MaterialId });

      expect(res.statusCode).toBe(200);
      expect(res.body.answer).toContain('deadlock');
    });

    it("prevents another user from accessing user1's study material in AI Q&A", async () => {
      const res = await request(app)
        .post('/api/ai/ask')
        .set('Authorization', `Bearer ${user2Token}`)
        .send({ question: 'What is a deadlock?', materialId: user1MaterialId });

      expect(res.statusCode).toBe(403);
    });

    it('handles AI service failure gracefully with 503', async () => {
      services.answerQuestionWithRAG.mockRejectedValueOnce(
        Object.assign(new Error('Gemini API timeout'), { statusCode: 503 })
      );

      const res = await request(app)
        .post('/api/ai/ask')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ question: 'Explain mutual exclusion.', materialId: user1MaterialId });

      expect(res.statusCode).toBe(503);
      expect(res.body.error).toMatch(/unavailable/i);
    });

    it('generates a 5-question quiz and saves quiz score', async () => {
      const quizRes = await request(app)
        .post('/api/ai/generate-quiz')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({ materialId: user1MaterialId });

      expect(quizRes.statusCode).toBe(200);
      expect(quizRes.body.questions).toHaveLength(5);

      const scoreRes = await request(app)
        .post('/api/scores')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          materialId: user1MaterialId,
          questions: quizRes.body.questions,
          selectedAnswers: ['Option A', 'Option A', 'Option B', 'Option A', 'Option C'],
        });

      expect(scoreRes.statusCode).toBe(201);
      expect(scoreRes.body.quizScore.score).toBe(3);
      expect(scoreRes.body.quizScore.totalQuestions).toBe(5);
    });
  });
});
