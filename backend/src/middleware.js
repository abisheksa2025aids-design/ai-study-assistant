const jwt = require('jsonwebtoken');
const multer = require('multer');
const { config } = require('./config');
const services = require('./services');

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    req.user = {
      userId: decoded.userId,
      email: decoded.email,
      name: decoded.name,
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

async function aiRateLimiter(req, res, next) {
  try {
    const userId = req.user?.userId || req.ip;
    const result = await services.checkRateLimit(userId, 20, 60);
    if (!result.allowed) {
      return res.status(429).json({
        error: 'Rate limit exceeded for AI requests. Please wait a minute and try again.',
      });
    }
    return next();
  } catch {
    return next();
  }
}

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
  fileFilter: (req, file, cb) => {
    const ext = file.originalname.split('.').pop().toLowerCase();
    const isPdf = ext === 'pdf' && file.mimetype === 'application/pdf';
    const isTxt = ext === 'txt' && file.mimetype === 'text/plain';

    if (isPdf || isTxt) {
      cb(null, true);
    } else {
      const err = new Error('Invalid file type. Only PDF and TXT files are allowed.');
      err.statusCode = 400;
      cb(err, false);
    }
  },
});

function errorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File size exceeds the 5MB limit.' });
    }
    return res.status(400).json({ error: `File upload error: ${err.message}` });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid resource ID format.' });
  }

  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: err.message });
  }

  const statusCode = err.statusCode || 500;
  const message =
    statusCode === 500 && config.nodeEnv === 'production'
      ? 'An unexpected internal server error occurred.'
      : err.message || 'Internal server error.';

  return res.status(statusCode).json({ error: message });
}

module.exports = {
  authenticate,
  aiRateLimiter,
  upload,
  errorHandler,
};
