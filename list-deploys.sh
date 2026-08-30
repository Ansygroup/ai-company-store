#!/usr/bin/env bash
# Prune old ai-company-store deployments, keep last 5 per env
PROJECT="ai-company-store"
echo "=== current deployments ==="
vercel ls "$PROJECT" 2>&1 | grep "$PROJECT" | head -40
echo "=== count ==="
vercel ls "$PROJECT" 2>&1 | grep -c "$PROJECT"
