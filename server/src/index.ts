import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { scenesRouter } from './routes/scenes';
import { attemptRouter } from './routes/attempt';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use('/images', express.static(join(process.cwd(), 'public', 'images')));
app.use('/narrations', express.static(join(process.cwd(), 'public', 'narrations')));
app.use('/api', scenesRouter);
app.use('/api', attemptRouter);

const clientDist = join(process.cwd(), 'client', 'dist');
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
  console.log(`Server listening on http://localhost:${port}`);
});
