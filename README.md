# whk duel online judge (WDOJ)

## Quick start (local dev)

### 1) Install required software

- Node.js LTS (18+)
- PostgreSQL
- Pandoc (for DOCX -> Markdown)

### 2) Create database

Create a PostgreSQL database named `wdoj`.

### 3) Configure server env

Copy `server/.env.example` to `server/.env` and update values:

- `DATABASE_URL`
- `JWT_SECRET`
- `DEEPSEEK_API_KEY`
- `CLIENT_ORIGIN`

### 4) Install dependencies

```bash
npm install
```

### 5) Initialize database schema

```bash
cd server
npx prisma migrate dev --name init
```

### 6) Run dev servers

```bash
npm run dev
```

- Frontend: http://localhost:5173
- Backend: http://localhost:5178

## Notes

- The first registered user becomes the admin.
- Uploads are stored in `server/data/uploads`.
- Admin config is available in the user center (only for admin).