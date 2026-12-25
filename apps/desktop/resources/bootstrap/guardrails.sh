#!/bin/sh
# pi-gui guardrails for staged files: oversized files and likely secrets.
# Skip once with: git commit --no-verify
WARN_BYTES=512000
BLOCK_BYTES=1048576
PATTERNS='-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}|sk-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|(password|passwd|secret|api_?key|token)[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"']{8,}["'"'"']'
TAB=$(printf '\t')
status=0
IFS='
'
for entry in $(git -c core.quotePath=false diff --cached --raw --no-abbrev --no-renames --diff-filter=d); do
  file=${entry#*"$TAB"}
  blob=$(echo "$entry" | cut -d ' ' -f 4)
  [ "$(git cat-file -t "$blob" 2>/dev/null)" = blob ] || continue
  size=$(git cat-file -s "$blob")
  if [ "$size" -ge "$BLOCK_BYTES" ]; then
    echo "guardrails: blocked: $file is $size bytes, the limit is $BLOCK_BYTES." >&2
    status=1
  elif [ "$size" -ge "$WARN_BYTES" ]; then
    echo "guardrails: warning: $file is $size bytes; files from $BLOCK_BYTES bytes are blocked." >&2
  fi
  if git cat-file blob "$blob" | grep -IiqE -e "$PATTERNS"; then
    echo "guardrails: blocked: $file has text that looks like a secret." >&2
    status=1
  fi
done
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks git --pre-commit --staged --redact --no-banner --log-level warn --verbose || status=1
fi
exit $status
