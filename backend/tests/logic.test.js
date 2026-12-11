process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret';

const {
  hashPassword,
  verifyPassword,
  calculateQuizScore,
  validateEmail,
  validatePassword,
  validateNoteInput,
  validateQuizResponse,
  chunkText,
} = require('../src/services');

describe('Business Logic & Validation Tests', () => {
  describe('Password Hashing & Verification', () => {
    it('hashes a password and verifies it correctly', async () => {
      const plain = 'studyPass123';
      const hashed = await hashPassword(plain);

      expect(hashed).not.toBe(plain);
      expect(hashed.length).toBeGreaterThan(20);

      const isMatch = await verifyPassword(plain, hashed);
      const isWrong = await verifyPassword('wrongPass', hashed);

      expect(isMatch).toBe(true);
      expect(isWrong).toBe(false);
    });
  });

  describe('Input Validation', () => {
    it('validates email addresses properly', () => {
      expect(validateEmail('student@university.edu')).toBe(true);
      expect(validateEmail('invalid-email')).toBe(false);
      expect(validateEmail('')).toBe(false);
      expect(validateEmail(null)).toBe(false);
    });

    it('validates password length (>= 6 characters)', () => {
      expect(validatePassword('123456')).toBe(true);
      expect(validatePassword('12345')).toBe(false);
      expect(validatePassword('')).toBe(false);
    });

    it('validates note title and content', () => {
      expect(validateNoteInput({ title: 'OS Notes', content: 'Deadlocks' }).valid).toBe(true);
      expect(validateNoteInput({ title: '  ', content: 'Deadlocks' }).valid).toBe(false);
      expect(validateNoteInput({ title: 'OS Notes', content: '' }).valid).toBe(false);
    });
  });

  describe('Quiz Response Validation', () => {
    const validQuiz = Array.from({ length: 5 }, (_, i) => ({
      question: `Question ${i + 1}?`,
      options: ['A', 'B', 'C', 'D'],
      correctAnswer: 'A',
      explanation: 'Because A is correct.',
    }));

    it('accepts a valid 5-question quiz', () => {
      expect(validateQuizResponse(validQuiz)).toEqual({ valid: true });
    });

    it('rejects a quiz that does not have 5 questions', () => {
      const result = validateQuizResponse(validQuiz.slice(0, 3));
      expect(result.valid).toBe(false);
    });

    it('rejects a question whose correctAnswer is not in options', () => {
      const invalidQuiz = JSON.parse(JSON.stringify(validQuiz));
      invalidQuiz[0].correctAnswer = 'Z';
      const result = validateQuizResponse(invalidQuiz);
      expect(result.valid).toBe(false);
    });
  });

  describe('Quiz Score Calculation', () => {
    const questions = [
      {
        question: 'Q1?',
        options: ['A', 'B', 'C', 'D'],
        correctAnswer: 'A',
        explanation: 'Exp 1',
      },
      {
        question: 'Q2?',
        options: ['A', 'B', 'C', 'D'],
        correctAnswer: 'C',
        explanation: 'Exp 2',
      },
    ];

    it('calculates score and detailed answer breakdown accurately', () => {
      const result = calculateQuizScore(questions, ['A', 'B']);
      expect(result.score).toBe(1);
      expect(result.totalQuestions).toBe(2);
      expect(result.answers[0].isCorrect).toBe(true);
      expect(result.answers[1].isCorrect).toBe(false);
      expect(result.answers[1].correctAnswer).toBe('C');
    });
  });

  describe('Text Chunking', () => {
    it('splits long text into overlapping chunks', () => {
      const longText = 'A'.repeat(1500);
      const chunks = chunkText(longText, 800, 150);
      expect(chunks.length).toBeGreaterThan(1);
      expect(chunks[0].length).toBe(800);
    });
  });
});
