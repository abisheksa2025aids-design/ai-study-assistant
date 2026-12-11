const express = require('express');
const controllers = require('./controllers');
const { authenticate, aiRateLimiter, upload } = require('./middleware');

const router = express.Router();

// Health Check
router.get('/health', controllers.healthCheck);

// Authentication
router.post('/auth/register', controllers.register);
router.post('/auth/login', controllers.login);

// Notes (Protected)
router.post('/notes', authenticate, controllers.createNote);
router.get('/notes', authenticate, controllers.getNotes);
router.put('/notes/:id', authenticate, controllers.updateNote);
router.delete('/notes/:id', authenticate, controllers.deleteNote);

// Study Materials (Protected)
router.post(
  '/materials/upload',
  authenticate,
  upload.single('file'),
  controllers.uploadMaterial
);
router.get('/materials', authenticate, controllers.getMaterials);
router.delete('/materials/:id', authenticate, controllers.deleteMaterial);

// AI Q&A & Quiz Generator (Protected + Rate Limited)
router.post('/ai/ask', authenticate, aiRateLimiter, controllers.askQuestion);
router.post('/ai/generate-quiz', authenticate, aiRateLimiter, controllers.generateQuiz);

// Quiz Scores (Protected)
router.post('/scores', authenticate, controllers.saveScore);
router.get('/scores', authenticate, controllers.getScores);

module.exports = router;
