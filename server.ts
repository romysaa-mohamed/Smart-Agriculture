import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import diagnoseHandler from './api/diagnose.js';
import diagnoseCompareHandler from './api/diagnose-compare.js';
import assistantHandler from './api/assistant.js';
import ttsHandler from './api/tts.js';
import weatherHandler from './api/weather.js';
import yieldForecastHandler from './api/yield-forecast.js';
import irrigationAdviceHandler from './api/irrigation-advice.js';
import riskPredictHandler from './api/risk-predict.js';
import anomalyDetectHandler from './api/anomaly-detect.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '10mb' }));

  // Mount API routes (mirrors Vercel /api/* functions)
  app.post('/api/diagnose', (req, res) => diagnoseHandler(req, res));
  app.post('/api/diagnose-compare', (req, res) => diagnoseCompareHandler(req, res));
  app.post('/api/assistant', (req, res) => assistantHandler(req, res));
  app.post('/api/tts', (req, res) => ttsHandler(req, res));
  app.get('/api/weather', (req, res) => weatherHandler(req, res));
  app.post('/api/yield-forecast', (req, res) => yieldForecastHandler(req, res));
  app.post('/api/irrigation-advice', (req, res) => irrigationAdviceHandler(req, res));
  app.post('/api/risk-predict', (req, res) => riskPredictHandler(req, res));
  app.post('/api/anomaly-detect', (req, res) => anomalyDetectHandler(req, res));

  if (process.env.NODE_ENV !== 'production') {
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(
          `export function createHotContext(){return{accept(){},prune(){},dispose(){},decline(){},invalidate(){},on(){},off(){},send(){}}}export function updateStyle(id,c){let s=document.querySelector('style[data-vite-dev-id="'+id+'"]');if(!s){s=document.createElement('style');s.setAttribute('data-vite-dev-id',id);document.head.appendChild(s)}s.textContent=c}export function removeStyle(id){document.querySelector('style[data-vite-dev-id="'+id+'"]')?.remove()}export function injectQuery(u){return u}export class ErrorOverlay{}`
        );
      });
    }

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Ghars server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
