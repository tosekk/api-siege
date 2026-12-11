#!/bin/zsh
# Starts API Siege on this Mac. Students open the address printed below on the lab PCs.
cd "$(dirname "$0")"
PORT=${PORT:-8080}
IP=$(ipconfig getifaddr en0 || ipconfig getifaddr en1)
echo ""
echo "  Students:  http://$IP:$PORT"
echo "  Teacher:   http://$IP:$PORT/teacher    key: $(cat data/teacher_key.txt 2>/dev/null || echo '(made on first start, see data/teacher_key.txt)')"
echo ""
cd server
caffeinate -dis ../.venv/bin/python -m uvicorn main:app --host 0.0.0.0 --port "$PORT" --log-level warning
