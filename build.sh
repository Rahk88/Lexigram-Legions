#!/bin/sh
# Assemble the single-file page from src/.
cd "$(dirname "$0")"
{ cat src/head.html; echo '<script>'; echo '// <core>'; cat src/enable.js; cat src/words.js; echo; cat src/core.js; cat src/duel.js; echo '// </core>'; cat src/stage.js; cat src/ui.js; echo '</script>'; } > word-forge-2.html
# Standalone copy for any web host: same game, duels over a direct browser link instead of claude.ai.
mkdir -p standalone
{ printf '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<style>*,*::before,*::after{box-sizing:border-box}html,body{margin:0}</style>\n'
  sed -n '1,/^<\/style>$/p' src/head.html | grep -v 'claude:viewport'; echo '</head>'; echo '<body>'; sed -n '/^<\/style>$/,$p' src/head.html | tail -n +2
  echo '<script>'; echo '// <core>'; cat src/enable.js; cat src/words.js; echo; cat src/core.js; cat src/duel.js; echo '// </core>'; cat src/net-peer.js; cat src/stage.js; cat src/ui.js; echo '</script>'; echo '</body>'; echo '</html>'; } > standalone/index.html
