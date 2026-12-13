# Fireup

## Start locally

1. Start Postgres:
   ```bash
   docker compose up -d
   ```
2. Start the backend:
   ```bash
   ./be-start.sh
   ```

## Environment variables

Create an optional `.env` file in the project root (see `.env.example`) to override the default configuration:

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8080` | HTTP port for the backend server |
| `DB_URL` | `jdbc:postgresql://localhost:5432/fireup` | JDBC connection URL for Postgres |
| `DB_USER` | `fireup` | Postgres database user |
| `DB_PASSWORD` | `fireup` | Postgres database password |
