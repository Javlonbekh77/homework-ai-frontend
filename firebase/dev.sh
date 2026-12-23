#!/bin/sh
# Lokal bulut muhiti (kalitsiz): Firebase emulyatori + S3 (moto, R2 o'rniga) + cloud API + sayt.
#   ./dev.sh emulators | s3 | api | web
# Sayt: http://localhost:5174  ·  Emulyator paneli: http://127.0.0.1:4000
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENV="$ROOT/../.venv-omr/bin"
NODE_BIN="${NODE_BIN:-$HOME/.nvm/versions/node/v20.20.2/bin}"
export PATH="$NODE_BIN:$PATH"

case "$1" in
  emulators)
    export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}"
    export PATH="$JAVA_HOME/bin:$PATH"
    cd "$ROOT/firebase" && exec npx firebase emulators:start --project demo-smartcheck
    ;;
  s3)
    exec "$VENV/moto_server" -H 127.0.0.1 -p 9000
    ;;
  api)
    export FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_PROJECT_ID=demo-smartcheck
    export R2_ENDPOINT=http://127.0.0.1:9000 R2_ACCESS_KEY_ID=test R2_SECRET_ACCESS_KEY=test R2_BUCKET=smartcheck-dev R2_REGION=us-east-1
    export CLOUD_WORKER="${CLOUD_WORKER:-1}"
    "$VENV/python" -c "import boto3; boto3.client('s3', endpoint_url='http://127.0.0.1:9000', aws_access_key_id='test', aws_secret_access_key='test', region_name='us-east-1').create_bucket(Bucket='smartcheck-dev')" 2>/dev/null || true
    cd "$ROOT/backend" && exec "$VENV/python" -m uvicorn omr_server:app --host 127.0.0.1 --port 8100
    ;;
  web)
    export VITE_DATA=firebase VITE_FIREBASE_EMULATOR=1 VITE_CLOUD_API_URL=http://127.0.0.1:8100
    cd "$ROOT/web" && exec npx vite --port 5174 --strictPort
    ;;
  *)
    echo "ishlatish: $0 emulators|s3|api|web" >&2; exit 1
    ;;
esac
