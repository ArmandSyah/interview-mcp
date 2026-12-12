FROM ghcr.io/astral-sh/uv:0.11.13 AS uv
FROM python:3.12-slim AS build
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

FROM python:3.12-slim
WORKDIR /app
COPY --from=build /app/.venv .venv
COPY server/sandbox/runner.py server/sandbox/languages.py server/sandbox/diagnostics.py server/sandbox/
COPY services/code_judge/admission.py services/code_judge/worker.py services/code_judge/microvm.py services/code_judge/examples.py services/code_judge/
COPY problems/access.json problems/
COPY site/practice/questions/ site/practice/questions/
ENV PYTHONDONTWRITEBYTECODE=1
USER 65532:65532
CMD ["/app/.venv/bin/python","-m","services.code_judge.worker"]
