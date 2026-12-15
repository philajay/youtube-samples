import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { apiRouter } from './routes/api';

// Reuse the repo-root .env (OPENROUTER_API_KEY).
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use('/api', apiRouter);

const clientDist = join(process.cwd(), 'client', 'dist');
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(join(clientDist, 'index.html'));
  });
}

const port = Number(process.env.BESTIE_PORT || 3100);
app.listen(port, () => {
  console.log(`Bestie server listening on http://localhost:${port}`);
});
