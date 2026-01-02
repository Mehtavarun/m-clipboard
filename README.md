# 📋 Secure Local Clipboard

A real-time, end-to-end encrypted sharing tool designed for local networks. It allows instant sharing of text and files between devices without persistent storage.

## 🔐 Security Features
* **Client-Side Encryption:** Uses AES-GCM; the server never sees raw data.
* **Ephemeral:** Data exists only in RAM and is cleared on restart.
* **Room Isolation:** Password-protected channels.

## 📡 Observability (OpenTelemetry)

This app is instrumented with **OpenTelemetry (OTel)** to emit structured logs without console spam.

* **Auto-Instrumentation:** Configured in `instrumentation.js`.
* **Environment Variables:**
    * `OTEL_SERVICE_NAME`: Sets the log filename (e.g., `clipboard`).
    * `OTEL_EXPORTER_OTLP_ENDPOINT`: Where to send logs (default: `http://localhost:4318`).

## 💻 Development

1.  **Install Dependencies:**
    ```bash
    npm install
    ```

2.  **Run Locally (Dev Mode):**
    ```bash
    npm run dev
    ```
    *Access at `http://localhost:5555`*

3.  **Run with OTel (Simulate Prod):**
    ```bash
    npm start
    ```

## 🐳 Docker Build

This Dockerfile is optimized for production (Alpine Linux base).

```bash
docker build -t clipboard .
docker run --name clipboard -p 5555:5555 -e OTEL_SERVICE_NAME=dev-test clipboard
```
