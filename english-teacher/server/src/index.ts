import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { scenesRouter } from './routes/scenes';
import { attemptRouter } from './routes/attempt';

// Shared repo-root .env
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const APP_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use('/images', express.static(join(APP_ROOT, 'public', 'images')));
app.use('/narrations', express.static(join(APP_ROOT, 'public', 'narrations')));
app.use('/api', scenesRouter);
app.use('/api', attemptRouter);

const clientDist = join(APP_ROOT, 'client', 'dist');
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/images') || req.path.startsWith('/narrations')) {
      next();
      return;
    }
    res.sendFile(join(clientDist, 'index.html'));
  });
}

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`English Teacher server listening on http://localhost:${port}`);
});
