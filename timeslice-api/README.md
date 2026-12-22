# TimeSlice API

Backend remoto em Node.js 22 + Express + Python 3 + yt-dlp + FFmpeg/FFprobe compatível com o frontend [TimeSlice Studio](https://darfditskkj.github.io/Timeslice-1.0/).

## Endpoints

- `GET /health` — verificação de saúde para Docker e hospedagens.
- `GET /api/download/capabilities` — plataformas, formatos, qualidades, limites e suporte a cookies.
- `POST /api/download/probe` — analisa URL (`{ url }`) e retorna título, duração, thumbnail proxied, flags de vídeo/áudio e qualidades.
- `GET /api/download/thumb/:token` — proxy seguro da thumbnail em memória (compatível com COEP).
- `POST /api/download/jobs` — inicia download em segundo plano (`{ url, title, mode, quality, container, audioFormat, audioBitrate }`).
- `GET /api/download/jobs/:id` — status (`pending`, `processing`, `completed`, `error`), progresso, velocidade, ETA e `downloadUrl`.
- `GET /api/download/jobs/:id/file` — streaming seguro do arquivo final.
- `DELETE /api/download/jobs/:id` — cancela o download e apaga arquivos temporários.

## Executar com Docker

```bash
cp .env.example .env
docker build -t timeslice-api .
docker run -d \
  --name timeslice-api \
  -p 3000:3000 \
  --env-file .env \
  --restart unless-stopped \
  timeslice-api
```

## Publicar no Render (Docker)

1. Suba o conteúdo desta pasta (`timeslice-api/`) para um repositório GitHub separado.
2. No Render, clique em **New + → Web Service** e conecte o repositório.
3. Em **Language/Runtime**, selecione **Docker**.
4. Em **Health Check Path**, informe `/health`.
5. Configure as variáveis de ambiente (copie de `.env.example`):
   - `ALLOWED_ORIGINS=https://darfditskkj.github.io`
   - `MAX_CONCURRENT_DOWNLOADS=2`
   - (Opcional) `YTDLP_COOKIES_BASE64=...` para ampliar compatibilidade com YouTube/Instagram.
6. Depois do deploy, cole `https://timeslice-api.onrender.com` no campo **API remota** da aba Downloader no frontend.
