# Arma la carpeta que se sube a Crazy Games: dist\crazygames (sin la pagina de info ni su video).
$raiz = Split-Path $PSScriptRoot -Parent
$salida = Join-Path $raiz 'dist\crazygames'
if (Test-Path $salida) { Remove-Item -Recurse -Force $salida }
New-Item -ItemType Directory -Force (Join-Path $salida 'ui') | Out-Null
Copy-Item (Join-Path $raiz 'public\index.html'), (Join-Path $raiz 'public\shared.js') $salida
Get-ChildItem (Join-Path $raiz 'public\ui') -File | Where-Object { $_.Name -notlike 'gameplay*' } | Copy-Item -Destination (Join-Path $salida 'ui')
$archivos = Get-ChildItem $salida -Recurse -File
"Listo: $salida ($($archivos.Count) archivos, $([math]::Round(($archivos | Measure-Object Length -Sum).Sum / 1MB, 2)) MB)"
