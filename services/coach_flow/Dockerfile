FROM ghcr.io/astral-sh/uv:0.11.13 AS uv
FROM python:3.12-slim
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app/services/coach_flow
COPY services/coach_flow/pyproject.toml services/coach_flow/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
WORKDIR /app
COPY services/coach_flow/*.py services/coach_flow/
COPY site/practice/questions/ site/practice/questions/
USER 65532:65532
EXPOSE 8080
CMD ["/app/services/coach_flow/.venv/bin/uvicorn","services.coach_flow.app:app","--host","0.0.0.0","--port","8080","--no-access-log"]
