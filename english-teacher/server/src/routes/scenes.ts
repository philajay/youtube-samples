import { Router } from 'express';
import { getSceneDetail, listScenes } from '../lib/scenes';

export const scenesRouter = Router();

scenesRouter.get('/scenes', (_req, res) => {
  res.json(listScenes());
});

scenesRouter.get('/scenes/:slug', async (req, res) => {
  const detail = await getSceneDetail(req.params.slug);
  if (!detail) {
    res.status(404).json({ error: 'Scene not found' });
    return;
  }
  res.json(detail);
});
