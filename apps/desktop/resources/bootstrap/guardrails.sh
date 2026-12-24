#!/bin/sh
# pi-gui guardrails for staged files: oversized files and likely secrets.
# Skip once with: git commit --no-verify
WARN_BYTES=512000
BLOCK_BYTES=1048576
PATTERNS='-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}|sk-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|(password|passwd|secret|api_?key|token)[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']{8,}["'"'"']'
status=0
IFS='
'
for file in $(git diff --cached --name-only --diff-filter=ACMR); do
  size=$(git cat-file -s ":$file")
  if [ "$size" -ge "$BLOCK_BYTES" ]; then
    echo "guardrails: blocked: $file is $size bytes, the limit is $BLOCK_BYTES." >&2
    status=1
  elif [ "$size" -ge "$WARN_BYTES" ]; then
    echo "guardrails: warning: $file is $size bytes; files from $BLOCK_BYTES bytes are blocked." >&2
  fi
  if git show ":$file" | grep -IiqE -e "$PATTERNS"; then
    echo "guardrails: blocked: $file has text that looks like a secret." >&2
    status=1
  fi
done
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks git --pre-commit --staged --redact --no-banner --log-level warn --verbose || status=1
fi
exit $status
