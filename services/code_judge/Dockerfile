FROM ghcr.io/astral-sh/uv:0.11.13 AS uv
FROM python:3.12-slim AS build
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --group desktop --no-install-project
COPY apps/desktop/scripts/prepare_python.py apps/desktop/scripts/
COPY apps/desktop/licenses/cpython-3.12.12.txt apps/desktop/licenses/
RUN .venv/bin/python apps/desktop/scripts/prepare_python.py

FROM python:3.12-slim
WORKDIR /app
COPY --from=build /app/.venv .venv
COPY --from=build /app/apps/desktop/backend/python-runner runtime
COPY server/sandbox/runner.py server/sandbox/wasi_worker.py server/sandbox/
COPY services/code_judge/worker.py services/code_judge/
ENV IWB_JUDGE_RUNTIME_DIR=/app/runtime PYTHONDONTWRITEBYTECODE=1
USER 65532:65532
CMD ["/app/.venv/bin/python","-m","services.code_judge.worker"]
