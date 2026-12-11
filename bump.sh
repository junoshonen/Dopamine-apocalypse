#!/bin/sh
# 배포 전에 실행: 브라우저가 예전 파일을 붙잡고 있지 않게 버전 번호를 바꾼다
V=$(date +%m%d%H%M%S)
sed -i "s#<script type=\"module\" src=\"app.js[^\"]*\"></script>#<script type=\"module\" src=\"app.js?v=$V\"></script>#" index.html
sed -i -E "s#from \"\./(firebase-config|default-data|explore|social|bunker)\.js(\?v=[0-9]+)?\"#from \"./\1.js?v=$V\"#g" app.js
sed -i -E "s|from \"\./items-data\.js(\?v=[0-9]+)?\"|from \"./items-data.js?v=$V\"|" bunker.js
sed -i -E "s#var mine=\"[0-9]+\"#var mine=\"$V\"#" index.html
printf "%s" "$V" > version.txt
echo "버전 $V"
