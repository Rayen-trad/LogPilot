FROM python:3.11-slim
RUN pip install --no-cache-dir fastembed==0.7.1 confluent-kafka==2.5.3 redis==5.0.8 \
    elasticsearch==8.15.1 drain3==0.9.11
# Bake the MiniLM model into the image so containers start offline.
ENV MODEL_DIR=/models PYTHONUNBUFFERED=1
RUN python -c "from fastembed import TextEmbedding; TextEmbedding('sentence-transformers/all-MiniLM-L6-v2', cache_dir='/models')"
WORKDIR /app
