const { User, Note, StudyMaterial, QuizScore } = require('./models');
const services = require('./services');
const mongoose = require('mongoose');

// ==========================================
// Health Check
// ==========================================

function healthCheck(req, res) {
  const dbState = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  return res.status(200).json({
    status: 'ok',
    service: 'AI Study Assistant API',
    database: dbState,
    timestamp: new Date().toISOString(),
  });
}

// ==========================================
// Authentication Controllers
// ==========================================

async function register(req, res, next) {
  try {
    const { name, email, password } = req.body || {};

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters long.' });
    }
    if (!services.validateEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (!services.validatePassword(password)) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const hashedPassword = await services.hashPassword(password);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
    });

    const token = services.generateToken(user);
    return res.status(201).json({
      message: 'Registration successful.',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};

    if (!services.validateEmail(email) || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Valid email and password are required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await services.verifyPassword(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = services.generateToken(user);
    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

// ==========================================
// Notes Controllers
// ==========================================

async function createNote(req, res, next) {
  try {
    const { title, content } = req.body || {};
    const validation = services.validateNoteInput({ title, content });
    if (!validation.valid) {
      return res.status(400).json({ error: validation.message });
    }

    const note = await Note.create({
      userId: req.user.userId,
      title: title.trim(),
      content: content.trim(),
    });

    return res.status(201).json({ note });
  } catch (err) {
    return next(err);
  }
}

async function getNotes(req, res, next) {
  try {
    const notes = await Note.find({ userId: req.user.userId }).sort({ updatedAt: -1 });
    return res.status(200).json({ notes });
  } catch (err) {
    return next(err);
  }
}

async function updateNote(req, res, next) {
  try {
    const { id } = req.params;
    const { title, content } = req.body || {};
    const validation = services.validateNoteInput({ title, content });
    if (!validation.valid) {
      return res.status(400).json({ error: validation.message });
    }

    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ error: 'Note not found.' });
    }
    if (note.userId.toString() !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied. You do not own this note.' });
    }

    note.title = title.trim();
    note.content = content.trim();
    await note.save();

    return res.status(200).json({ note });
  } catch (err) {
    return next(err);
  }
}

async function deleteNote(req, res, next) {
  try {
    const { id } = req.params;
    const note = await Note.findById(id);
    if (!note) {
      return res.status(404).json({ error: 'Note not found.' });
    }
    if (note.userId.toString() !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied. You do not own this note.' });
    }

    await Note.deleteOne({ _id: note._id });
    return res.status(200).json({ message: 'Note deleted successfully.' });
  } catch (err) {
    return next(err);
  }
}

// ==========================================
// Study Materials Controllers
// ==========================================

async function uploadMaterial(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Please select a PDF or TXT file to upload.' });
    }

    let extractedText;
    try {
      extractedText = await services.extractTextFromFile(req.file);
    } catch (extractErr) {
      return res.status(400).json({ error: extractErr.message });
    }

    const chunks = services.chunkText(extractedText);
    const ext = req.file.originalname.split('.').pop().toLowerCase();
    const fileType = ext === 'pdf' ? 'pdf' : 'txt';

    const material = await StudyMaterial.create({
      userId: req.user.userId,
      fileName: req.file.originalname,
      fileType,
      fileSize: req.file.size || req.file.buffer.length,
      chunkCount: chunks.length,
      extractedText,
    });

    try {
      await services.upsertMaterialChunks({
        userId: req.user.userId,
        materialId: material._id.toString(),
        fileName: material.fileName,
        chunks,
      });
    } catch (aiErr) {
      await StudyMaterial.deleteOne({ _id: material._id });
      return res.status(aiErr.statusCode || 503).json({
        error: `Failed to index study material in vector database: ${aiErr.message}`,
      });
    }

    await services.bumpUserMaterialVersion(req.user.userId);

    return res.status(201).json({
      message: 'Study material uploaded and indexed successfully.',
      material: {
        _id: material._id,
        fileName: material.fileName,
        fileType: material.fileType,
        fileSize: material.fileSize,
        chunkCount: material.chunkCount,
        createdAt: material.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getMaterials(req, res, next) {
  try {
    const cacheKey = `materials:user:${req.user.userId}:list`;
    const cached = await services.getCache(cacheKey);
    if (cached) {
      return res.status(200).json({ materials: cached, cached: true });
    }

    const materials = await StudyMaterial.find({ userId: req.user.userId })
      .select('-extractedText')
      .sort({ createdAt: -1 });

    await services.setCache(cacheKey, materials, 300);
    return res.status(200).json({ materials, cached: false });
  } catch (err) {
    return next(err);
  }
}

async function deleteMaterial(req, res, next) {
  try {
    const { id } = req.params;
    const material = await StudyMaterial.findById(id);
    if (!material) {
      return res.status(404).json({ error: 'Study material not found.' });
    }
    if (material.userId.toString() !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied. You do not own this study material.' });
    }

    await services.deleteMaterialVectors(material._id.toString(), material.chunkCount);
    await StudyMaterial.deleteOne({ _id: material._id });
    await services.bumpUserMaterialVersion(req.user.userId);

    return res.status(200).json({ message: 'Study material deleted successfully.' });
  } catch (err) {
    return next(err);
  }
}

// ==========================================
// AI Controllers (RAG Q&A and Quiz Generator)
// ==========================================

async function askQuestion(req, res, next) {
  try {
    const { question, materialId } = req.body || {};

    if (!question || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Please enter a question.' });
    }

    if (materialId) {
      const material = await StudyMaterial.findById(materialId);
      if (!material) {
        return res.status(404).json({ error: 'Selected study material not found.' });
      }
      if (material.userId.toString() !== req.user.userId) {
        return res.status(403).json({ error: 'Access denied to the selected study material.' });
      }
    } else {
      const count = await StudyMaterial.countDocuments({ userId: req.user.userId });
      if (count === 0) {
        return res.status(400).json({
          error: 'Please upload at least one study material before asking questions.',
        });
      }
    }

    const trimmedQuestion = question.trim();
    const version = await services.getUserMaterialVersion(req.user.userId);
    const cacheKey = `ai:ask:user:${req.user.userId}:mat:${materialId || 'all'}:v${version}:q:${services.hashText(trimmedQuestion.toLowerCase())}`;

    const cached = await services.getCache(cacheKey);
    if (cached) {
      return res.status(200).json({ ...cached, cached: true });
    }

    let result;
    try {
      result = await services.answerQuestionWithRAG({
        userId: req.user.userId,
        materialId: materialId || null,
        question: trimmedQuestion,
      });
    } catch (aiErr) {
      return res.status(aiErr.statusCode || 503).json({
        error: `AI service is currently unavailable: ${aiErr.message}`,
      });
    }

    await services.setCache(cacheKey, result, 300);
    return res.status(200).json({ ...result, cached: false });
  } catch (err) {
    return next(err);
  }
}

async function generateQuiz(req, res, next) {
  try {
    const { materialId } = req.body || {};
    if (!materialId) {
      return res.status(400).json({ error: 'materialId is required to generate a quiz.' });
    }

    const material = await StudyMaterial.findById(materialId);
    if (!material) {
      return res.status(404).json({ error: 'Study material not found.' });
    }
    if (material.userId.toString() !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied to the selected study material.' });
    }

    let questions;
    try {
      questions = await services.generateQuizFromText(material.extractedText);
    } catch (aiErr) {
      return res.status(aiErr.statusCode || 503).json({
        error: `Failed to generate quiz: ${aiErr.message}`,
      });
    }

    return res.status(200).json({
      materialId: material._id,
      fileName: material.fileName,
      questions,
    });
  } catch (err) {
    return next(err);
  }
}

// ==========================================
// Quiz Scores Controllers
// ==========================================

async function saveScore(req, res, next) {
  try {
    const { materialId, questions, selectedAnswers, score, totalQuestions, answers } =
      req.body || {};

    if (!materialId) {
      return res.status(400).json({ error: 'materialId is required.' });
    }

    const material = await StudyMaterial.findById(materialId);
    if (!material) {
      return res.status(404).json({ error: 'Study material not found.' });
    }
    if (material.userId.toString() !== req.user.userId) {
      return res.status(403).json({ error: 'Access denied to this study material.' });
    }

    let scorePayload;
    if (Array.isArray(questions) && questions.length > 0) {
      scorePayload = services.calculateQuizScore(questions, selectedAnswers || []);
    } else if (typeof score === 'number' && typeof totalQuestions === 'number' && totalQuestions > 0) {
      scorePayload = {
        score,
        totalQuestions,
        answers: Array.isArray(answers) ? answers : [],
      };
    } else {
      return res.status(400).json({ error: 'Valid quiz questions and answers are required.' });
    }

    const saved = await QuizScore.create({
      userId: req.user.userId,
      materialId,
      score: scorePayload.score,
      totalQuestions: scorePayload.totalQuestions,
      answers: scorePayload.answers,
    });

    return res.status(201).json({ quizScore: saved });
  } catch (err) {
    return next(err);
  }
}

async function getScores(req, res, next) {
  try {
    const scores = await QuizScore.find({ userId: req.user.userId })
      .populate('materialId', 'fileName fileType')
      .sort({ createdAt: -1 });
    return res.status(200).json({ scores });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  healthCheck,
  register,
  login,
  createNote,
  getNotes,
  updateNote,
  deleteNote,
  uploadMaterial,
  getMaterials,
  deleteMaterial,
  askQuestion,
  generateQuiz,
  saveScore,
  getScores,
};
