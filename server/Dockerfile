FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# The pinned recognition weights get their own layer, so code changes don't re-download them.
ENV ENCODER_PATH=/opt/models/encoder.onnx
COPY app/ml/encoder.py /tmp/encoder.py
RUN python /tmp/encoder.py "$ENCODER_PATH"

COPY . .

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
