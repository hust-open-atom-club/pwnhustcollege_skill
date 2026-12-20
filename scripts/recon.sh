#!/bin/bash
# pwnhustcollege reconnaissance script
# Run on the remote host to gather challenge binary information
# Usage: bash recon.sh [/path/to/binary]  (default: /challenge/solve)

BINARY="${1:-/challenge/solve}"
DESC="${2:-/challenge/DESCRIPTION.md}"

echo "=============================================="
echo "  pwnhustcollege Reconnaissance Report"
echo "  Target: $BINARY"
echo "=============================================="

# Challenge description
if [ -f "$DESC" ]; then
  echo ""
  echo "--- CHALLENGE DESCRIPTION ---"
  cat "$DESC"
fi

echo ""
echo "--- FILE INFO ---"
if [ ! -e "$BINARY" ]; then
  echo "(binary not found: $BINARY)" >&2
  exit 1
fi
FILE_INFO="$(file -L "$BINARY" 2>/dev/null || true)"
echo "${FILE_INFO:-(file unavailable)}"

if ! printf '%s\n' "$FILE_INFO" | grep -q ELF; then
  echo ""
  echo "(target is not an ELF binary (see FILE INFO above) — skipping ELF-specific"
  echo " checks; follow DESCRIPTION.md or the program's own instructions)"
  echo ""
  echo "--- INTERESTING STRINGS ---"
  strings "$BINARY" 2>/dev/null | grep -iE 'flag|/bin/sh|/bin/bash|cat |system|exec|secret|password|admin|root|win|success|congratulation' || echo "(no interesting strings found)"
  echo ""
  echo "=============================================="
  echo "  Reconnaissance complete"
  echo "=============================================="
  exit 0
fi

echo ""
echo "--- ELF ARCHITECTURE ---"
readelf -h "$BINARY" 2>/dev/null | grep -E "Class:|Data:|Machine:|Entry point address:" || echo "(readelf unavailable)"

echo ""
echo "--- SECURITY PROTECTIONS ---"
checksec --file="$BINARY" 2>&1 || checksec "$BINARY" 2>&1 || echo "(checksec unavailable)"

echo ""
echo "--- PROGRAM HEADERS ---"
readelf -l "$BINARY" 2>/dev/null | grep -E "STACK|GNU_STACK|RELRO" || echo "(readelf unavailable)"

echo ""
echo "--- SYMBOLS ---"
readelf -s "$BINARY" 2>/dev/null | grep -E 'FUNC|OBJECT' | grep -v 'GLIBC\|__' | head -30 || echo "(readelf unavailable)"
nm "$BINARY" 2>/dev/null | grep -E ' [TtWw] ' | grep -v '@@\|GLIBC\|__' | head -30 || true

echo ""
echo "--- DISASSEMBLY: main ---"
objdump -d "$BINARY" 2>/dev/null | sed -n '/<main>:/,/^$/p' | head -60 || echo "(objdump unavailable)"

echo ""
echo "--- DISASSEMBLY: notable functions ---"
# disassemble every function main calls (plus the classic shortlist, deduplicated)
CALLEES="$(objdump -d "$BINARY" 2>/dev/null | sed -n '/<main>:/,/^$/p' \
  | grep -oE '(^|[[:space:]])(call[a-z]*|blx?)[[:space:]][^<]*<[a-zA-Z_][a-zA-Z0-9_]*>@?' \
  | sed 's/.*<//;s/>.*//' | sort -u)"
NOTABLE_FUNCS="$(printf '%s\n' $CALLEES win flag shell cat_flag get_flag vuln exploit hack target solve | sort -u)"
for func in $NOTABLE_FUNCS; do
  objdump -d "$BINARY" 2>/dev/null | sed -n "/<$func>:/,/^$/p" | head -20
done

echo ""
echo "--- INTERESTING STRINGS ---"
strings "$BINARY" 2>/dev/null | grep -iE 'flag|/bin/sh|/bin/bash|cat |system|exec|secret|password|admin|root|win|success|congratulation' || echo "(no interesting strings found)"

echo ""
echo "--- PLT ENTRIES ---"
objdump -d "$BINARY" 2>/dev/null | grep '@plt>' | head -20 || echo "(no PLT entries visible)"

echo ""
echo "=============================================="
echo "  Reconnaissance complete"
echo "=============================================="
