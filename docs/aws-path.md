# RescueByte — AWS Production Migration Path & Operations Guide

## 1. Current MVP (Local Windows) vs AWS Target Mapping

| Concern | Local MVP (Current) | AWS Production Target |
|---|---|---|
| **Visual AI Advisory** | **Amazon Bedrock (`global.amazon.nova-2-lite-v1:0`) live via `boto3` `converse`**, automatic failover to Google Gemini + Offline Fallback | Same `AIProviderCoordinator` in Amazon ECS using IAM Task Role (no static keys) |
| **API Compute** | Single-process `uvicorn app.main:app` | Amazon ECS Fargate behind Application Load Balancer |
| **Frontend Hosting** | Next.js App Router (`localhost:3000`) | AWS Amplify Hosting or ECS Fargate service |
| **Relational Database** | SQLite in WAL mode (`rescuebyte.db` / `rescuebyte_demo.db`) | Amazon RDS for PostgreSQL (retains partial unique index `uq_claims_active_donation`) |
| **Media & Evidence Uploads** | Local `./uploads/` directory served via authorized FastAPI endpoint | Private Amazon S3 bucket with server-side encryption (SSE-S3/KMS) and short-lived pre-signed URLs |
| **Timeout & Retention Sweeps** | Single-process asyncio worker (`timeout_sweep_loop`) | Amazon EventBridge Scheduler + SQS / ECS scheduled task |
| **Real-Time SSE Fan-Out** | SQLite `events` table + in-process `asyncio.Queue` hub | Amazon ElastiCache (Redis Pub/Sub) + PostgreSQL `events` table for `Last-Event-ID` replay |
| **Secrets & Auth** | `.env` + Argon2 + `HttpOnly` signed cookie | AWS Secrets Manager + Amazon Cognito (or rotated KMS-backed session secrets) |
| **Observability** | Structured request-ID logs (`rescuebyte`) | Amazon CloudWatch Logs + Alarms on `5xx`, Bedrock/Gemini failover rate, and timeout sweeps |

## 2. Database Backup Command (SQLite MVP)
Because the MVP runs SQLite in WAL mode, use SQLite's online `.backup` API rather than copying raw files mid-write:

```powershell
backend\.venv\Scripts\python.exe -c "import sqlite3; src=sqlite3.connect('backend/data/rescuebyte_demo.db'); dst=sqlite3.connect('backend/data/backup_rescuebyte_demo.db'); src.backup(dst); dst.close(); src.close(); print('Backup complete')"
```

## 3. Enabling Live Amazon Bedrock & Google Gemini After Handoff
1. Copy `.env.example` to `.env` in the project root.
2. Set:
   - `AI_PROVIDER=auto`
   - `AWS_REGION=us-east-1`
   - `BEDROCK_MODEL_ID=global.amazon.nova-2-lite-v1:0`
   - `AWS_BEARER_TOKEN_BEDROCK=<your-bedrock-api-key>`
   - `GEMINI_MODEL=gemini-3.5-flash-lite`
   - `GEMINI_API_KEY=<your-gemini-api-key>`
3. Restart `.\start_backend.ps1`. Verify `GET /api/v1/system/model-status` reports `READY_BEDROCK` (or `READY_GEMINI` if only Gemini is set).
