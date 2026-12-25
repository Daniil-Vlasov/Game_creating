#!/bin/bash
# bump.sh X.Y.Z - версия в package.json, package-lock.json и public/sw.js
cd "$(dirname "$0")/../.."; O=$(node -p "require('./package.json').version"); sed -i "s/${O//./\\.}/$1/" package.json public/sw.js; sed -i "1,12s/${O//./\\.}/$1/" package-lock.json; grep -c "$1" package.json public/sw.js package-lock.json
