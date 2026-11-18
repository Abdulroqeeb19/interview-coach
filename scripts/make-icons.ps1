Add-Type -AssemblyName System.Drawing

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-Mark([int]$size, [string]$outPath, [string]$barColor, [switch]$Background) {
  $barCount = if ($size -ge 64) { 5 } else { 3 }
  $heights = if ($barCount -eq 5) { @(0.18, 0.34, 0.48, 0.34, 0.18) } else { @(0.28, 0.48, 0.28) }

  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)

  if ($Background) {
    $pad = [float]($size * 0.06)
    $bg = New-RoundedPath $pad $pad ($size - 2 * $pad) ($size - 2 * $pad) ($size * 0.22)
    $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#0E1116'))
    $g.FillPath($bgBrush, $bg)
    $bg.Dispose()
    $bgBrush.Dispose()
  }

  $barW = [float]($size * 0.07)
  $gap = [float]($size * 0.08)
  $total = $barCount * $barW + ($barCount - 1) * $gap
  $startX = ($size - $total) / 2
  $midY = $size / 2
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml($barColor))

  for ($i = 0; $i -lt $barCount; $i++) {
    $h = $heights[$i] * $size
    $x = $startX + $i * ($barW + $gap)
    $y = $midY - $h / 2
    $bar = New-RoundedPath $x $y $barW $h ($barW / 2)
    $g.FillPath($brush, $bar)
    $bar.Dispose()
  }

  $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  $brush.Dispose()
  Write-Output "wrote $outPath"
}

$root = Join-Path $PSScriptRoot '..\resources'
New-Item -ItemType Directory -Force -Path $root | Out-Null
New-Mark 512 (Join-Path $root 'icon.png') '#7CFFB2' -Background
# Windows: the dark square keeps the glyph visible on both light and dark taskbars.
New-Mark 32 (Join-Path $root 'tray-win.png') '#7CFFB2' -Background
# macOS: a transparent template glyph, recolored by the menu bar.
New-Mark 32 (Join-Path $root 'tray-light.png') '#7CFFB2'
