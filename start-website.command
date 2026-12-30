#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Download the LTS version from https://nodejs.org, install it, then double-click this file again."
  read -p "Press Enter to close"; exit 1
fi
if [ ! -f .env ]; then cp .env.example .env; echo "Fill in your MySQL details in the .env file, then double-click this file again."; open -e .env; exit 0; fi
[ -d node_modules ] || npm install || { read -p "Press Enter to close"; exit 1; }
npm run setup || { read -p "Press Enter to close"; exit 1; }
( sleep 1.5; open "http://localhost:8000/admin" ) &
node server.js
