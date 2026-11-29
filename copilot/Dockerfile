FROM node:24-alpine AS build-step
WORKDIR /app
ENV PATH=/node_modules/.bin:$PATH
COPY frontend ./frontend
RUN cd frontend && yarn install
RUN cd frontend && REACT_APP_API_HOST=/api yarn build

# Use glibc-based image to get pre-compiled wheels for grpcio and tiktoken
FROM python:3.13-slim

WORKDIR /app
RUN mkdir -p ./frontend/build
COPY --from=build-step ./app/frontend/build ./frontend/build

COPY requirements.txt ./requirements.txt
RUN pip3 install -r ./requirements.txt
# LogPilot: MiniLM query embeddings (same model as the RAG indexer) and Redis (live incidents, cache)
RUN pip3 install fastembed==0.7.1 redis==5.0.8
ENV MODEL_DIR=/models
RUN python -c "from fastembed import TextEmbedding; TextEmbedding('sentence-transformers/all-MiniLM-L6-v2', cache_dir='/models')"

RUN mkdir -p ./api
COPY api ./api

EXPOSE 4000

# Default to disabling instrumentation, can be overridden to false in
# docker invocations to reenable.
ENV OTEL_SDK_DISABLED=true
ENTRYPOINT [ "opentelemetry-instrument" ]

CMD [ "python", "api/app.py" ]
