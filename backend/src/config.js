require('dotenv').config();
const mongoose = require('mongoose');

const config = {
  port: Number(process.env.PORT) || 5000,
  mongodbUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
  ollamaChatModel: process.env.OLLAMA_CHAT_MODEL || 'llama3.2:3b',
  ollamaEmbedModel: process.env.OLLAMA_EMBED_MODEL || 'nomic-embed-text',
  pineconeApiKey: process.env.PINECONE_API_KEY || '',
  pineconeIndex: process.env.PINECONE_INDEX || 'ai-study-assistant',
  redisUrl: process.env.REDIS_URL || '',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  nodeEnv: process.env.NODE_ENV || 'development',
};

async function connectDB() {
  if (!config.mongodbUri) {
    throw new Error('MONGODB_URI is not configured in environment variables.');
  }

  await mongoose.connect(config.mongodbUri);
  console.log('Connected to MongoDB');
}

module.exports = {
  config,
  connectDB,
};
