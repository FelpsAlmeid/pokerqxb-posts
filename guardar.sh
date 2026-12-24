#!/usr/bin/env bash
# Envia a pasta estado/ ao repositório. Sai com erro se o envio não for confirmado.
set -euo pipefail
git config user.name 'Felipe de Almeida'
git config user.email '175833530+FelpsAlmeid@users.noreply.github.com'
git add estado
git diff --cached --quiet || git commit -q -m 'Registra o andamento da publicação'
for _ in 1 2 3; do
  if git pull -q --rebase origin main; then
    git push -q origin HEAD:main && exit 0
  else
    git rebase --abort 2>/dev/null || true
  fi
  sleep "${PAUSA:-5}"
done
exit 1
