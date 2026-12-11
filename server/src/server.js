const app = require('./app');
const { config, connectDB } = require('./config');
const { initRedis } = require('./services');

async function startServer() {
  try {
    await connectDB();
    initRedis();

    app.listen(config.port, () => {
      console.log(`AI Study Assistant server running on port ${config.port}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

startServer();
