const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { config } = require('./config');
const routes = require('./routes');
const { errorHandler } = require('./middleware');

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: config.clientUrl ? config.clientUrl.split(',').map((u) => u.trim()) : '*',
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

app.use('/api', routes);

app.use((req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use(errorHandler);

module.exports = app;
