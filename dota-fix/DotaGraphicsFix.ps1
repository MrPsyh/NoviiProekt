# Dota 2 Graphics Fix — диагностика и лечение вылетов из-за графики
# Запуск: двойной клик по run.bat (или правый клик -> "Выполнить с помощью PowerShell")

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$Host.UI.RawUI.WindowTitle = 'Dota 2 Graphics Fix'

function Write-Title($t) { Write-Host ''; Write-Host "=== $t ===" -ForegroundColor Cyan }
function Write-Ok($t)    { Write-Host "  [OK] $t" -ForegroundColor Green }
function Write-Warn($t)  { Write-Host "  [!]  $t" -ForegroundColor Yellow }
function Write-Bad($t)   { Write-Host "  [X]  $t" -ForegroundColor Red }
function Write-Info($t)  { Write-Host "       $t" -ForegroundColor Gray }
function Pause-Key { Write-Host ''; Read-Host 'Нажми Enter, чтобы вернуться в меню' | Out-Null }

function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Test-DotaRunning { [bool](Get-Process -Name 'dota2' -ErrorAction SilentlyContinue) }

# ---------- Поиск Steam и Dota ----------
function Get-SteamPath {
    $p = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
    if (-not $p) { $p = (Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Valve\Steam' -ErrorAction SilentlyContinue).InstallPath }
    if ($p) { return ($p -replace '/', '\') }
    return $null
}

function Get-DotaPath {
    $steam = Get-SteamPath
    if (-not $steam) { return $null }
    $libs = @($steam)
    $vdf = Join-Path $steam 'steamapps\libraryfolders.vdf'
    if (Test-Path $vdf) {
        $txt = Get-Content $vdf -Raw
        foreach ($m in [regex]::Matches($txt, '"path"\s+"([^"]+)"')) {
            $libs += ($m.Groups[1].Value -replace '\\\\', '\')
        }
    }
    foreach ($l in ($libs | Select-Object -Unique)) {
        $d = Join-Path $l 'steamapps\common\dota 2 beta'
        if (Test-Path $d) { return $d }
    }
    return $null
}

function Get-VideoTxtFiles {
    $files = @()
    $dota = Get-DotaPath
    if ($dota) {
        $f = Join-Path $dota 'game\dota\cfg\video.txt'
        if (Test-Path $f) { $files += $f }
    }
    $steam = Get-SteamPath
    if ($steam -and (Test-Path (Join-Path $steam 'userdata'))) {
        Get-ChildItem (Join-Path $steam 'userdata') -Directory -ErrorAction SilentlyContinue | ForEach-Object {
            $f = Join-Path $_.FullName '570\remote\cfg\video.txt'
            if (Test-Path $f) { $files += $f }
        }
    }
    return $files
}

# ---------- Расшифровка виновника вылета ----------
function Explain-Module([string]$m) {
    $m = $m.ToLower()
    switch -Regex ($m) {
        'nvwgf2um|nvlddmkm|nvoglv|nvd3dum|nvgpucomp|nvapi'   { return 'Драйвер NVIDIA. Обнови драйвер начисто (DDU + свежий Game Ready) или откатись на прошлую версию.' }
        'atidxx|amdxx|atiumd|amdvlk|atiuxp|amdxc|aticfx'     { return 'Драйвер AMD. Обнови/переустанови драйвер Adrenalin, отключи Anti-Lag и Radeon Boost.' }
        'igd10|igdumd|igc64|igd12|igxelp|ig9icd|igdgmm'      { return 'Драйвер Intel (встройка). Обнови драйвер с сайта Intel; если есть дискретная карта — заставь Dota работать на ней.' }
        'rendersystemvulkan|vulkan-1'                        { return 'Ошибка Vulkan. Переключи Dota на DirectX 11 (параметр -dx11).' }
        'rendersystemdx11|d3d11|dxgi'                        { return 'Ошибка DirectX 11. Попробуй Vulkan (-vulkan), почисти кэш шейдеров, обнови драйвер.' }
        'gameoverlayrenderer'                                { return 'Оверлей Steam. Отключи его для Dota (Свойства игры -> Общие -> Оверлей).' }
        'rtsshooks|rtsscore'                                 { return 'RivaTuner / MSI Afterburner. Закрой их или добавь dota2.exe в исключения.' }
        'discord'                                            { return 'Оверлей Discord. Отключи внутриигровой оверлей в настройках Discord.' }
        'nvspcap|nvcamera|nvdlisr'                           { return 'Оверлей GeForce Experience / NVIDIA App. Отключи внутриигровой оверлей.' }
        'graphics-hook|obs'                                  { return 'Хук OBS. Используй захват экрана вместо захвата игры или закрой OBS.' }
        'engine2|client|server|panorama|schemasystem|tier0'  { return 'Сама игра. Проверь целостность файлов (пункт 7 в меню).' }
        'ntdll|kernelbase|ucrtbase|msvcp|vcruntime'          { return 'Общая системная ошибка: часто нехватка памяти, разгон или сторонние программы. Убери разгон, закрой лишнее, обнови VC++ Redistributable.' }
        default                                              { return 'Неизвестный модуль. Начни с драйвера видеокарты и проверки файлов игры.' }
    }
}

# ---------- 1. Диагностика ----------
function Invoke-Diagnostics {
    Write-Title 'Компьютер'
    $os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
    if ($os) {
        $ramTotal = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
        $ramFree  = [math]::Round($os.FreePhysicalMemory / 1MB, 1)
        Write-Info "$($os.Caption) (сборка $($os.BuildNumber))"
        if ($ramTotal -lt 8) { Write-Warn "Оперативной памяти $ramTotal ГБ — для Dota маловато, закрывай браузер во время игры." }
        else { Write-Ok "Оперативная память: $ramTotal ГБ (свободно сейчас $ramFree ГБ)" }
    }

    Write-Title 'Видеокарта'
    $gpus = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue
    foreach ($g in $gpus) {
        Write-Info "$($g.Name)"
        Write-Info "  Драйвер: $($g.DriverVersion)"
        if ($g.DriverDate) {
            $age = ((Get-Date) - $g.DriverDate).Days
            if ($age -gt 180) { Write-Warn "  Драйверу $age дней — пора обновить." }
            else { Write-Ok "  Драйверу $age дней — свежий." }
        }
        if ($g.CurrentRefreshRate) { Write-Info "  Частота экрана: $($g.CurrentRefreshRate) Гц" }
    }
    if (@($gpus).Count -gt 1) { Write-Warn 'Найдено несколько видеокарт: убедись, что Dota запускается на дискретной (Параметры -> Дисплей -> Графика).' }

    Write-Title 'Dota 2'
    $dota = Get-DotaPath
    if ($dota) { Write-Ok "Игра найдена: $dota" } else { Write-Bad 'Не нашёл папку игры через Steam.' }
    $vids = Get-VideoTxtFiles
    foreach ($v in $vids) {
        $t = Get-Content $v -Raw
        $fs = [regex]::Match($t, '"setting\.fullscreen"\s+"(\d)"').Groups[1].Value
        Write-Info "Конфиг графики: $v"
        if ($fs -eq '1') { Write-Warn '  Стоит полноэкранный режим — он чаще вылетает при Alt+Tab. Лучше «окно без рамки» (пункт 2).' }
    }

    Write-Title 'Вылеты dota2.exe за последние 30 дней (журнал Windows)'
    $since = (Get-Date).AddDays(-30)
    $crashes = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = 1000; StartTime = $since } -ErrorAction SilentlyContinue |
        Where-Object { $_.Properties.Count -gt 3 -and $_.Properties[0].Value -like 'dota2*' })
    if ($crashes.Count -eq 0) {
        Write-Ok 'Записей о падении dota2.exe нет.'
    } else {
        Write-Bad "Падений: $($crashes.Count)"
        $groups = $crashes | Group-Object { $_.Properties[3].Value } | Sort-Object Count -Descending
        foreach ($gr in $groups) {
            $last = ($gr.Group | Sort-Object TimeCreated -Descending | Select-Object -First 1).TimeCreated
            Write-Host ("  {0,3} раз(а)  модуль: {1}   (последний: {2:dd.MM HH:mm})" -f $gr.Count, $gr.Name, $last) -ForegroundColor White
            Write-Info ("        -> " + (Explain-Module $gr.Name))
        }
    }
    $hangs = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = 1002; StartTime = $since } -ErrorAction SilentlyContinue |
        Where-Object { $_.Properties.Count -gt 0 -and $_.Properties[0].Value -like 'dota2*' })
    if ($hangs.Count -gt 0) { Write-Warn "Зависаний dota2.exe: $($hangs.Count) — часто это перегрев или нехватка памяти." }

    Write-Title 'Сбросы видеодрайвера (TDR)'
    $tdr = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 4101; StartTime = $since } -ErrorAction SilentlyContinue)
    if ($tdr.Count -eq 0) { Write-Ok 'Драйвер видеокарты не сбрасывался.' }
    else {
        Write-Bad "Драйвер «перестал отвечать» $($tdr.Count) раз(а). Последний: $($tdr[0].TimeCreated)"
        Write-Info 'Это классическая причина вылета посреди катки. Помогает: чистая переустановка драйвера,'
        Write-Info 'снятие разгона видеокарты, ограничение FPS, увеличение TdrDelay (пункт 6).'
    }
    $power = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 41; StartTime = $since } -ErrorAction SilentlyContinue)
    if ($power.Count -gt 0) { Write-Warn "Внезапных перезагрузок ПК: $($power.Count). Проверь температуру и блок питания." }

    Write-Title 'Программы, которые часто мешают'
    $bad = @{ 'RTSS' = 'RivaTuner'; 'MSIAfterburner' = 'MSI Afterburner'; 'obs64' = 'OBS'; 'Overwolf' = 'Overwolf'; 'Discord' = 'Discord (проверь оверлей)'; 'NVIDIA Share' = 'Оверлей NVIDIA'; 'RadeonSoftware' = 'AMD Adrenalin (оверлей)' }
    $found = $false
    foreach ($k in $bad.Keys) {
        if (Get-Process -Name $k -ErrorAction SilentlyContinue) { Write-Warn "Запущен: $($bad[$k])"; $found = $true }
    }
    if (-not $found) { Write-Ok 'Ничего подозрительного не запущено.' }

    if ($dota) {
        $dumps = @(Get-ChildItem $dota -Recurse -Filter '*.mdmp' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending)
        if ($dumps.Count -gt 0) {
            Write-Title 'Дампы падений игры'
            Write-Info "Найдено: $($dumps.Count). Последний: $($dumps[0].FullName) ($($dumps[0].LastWriteTime))"
        }
    }
    Pause-Key
}

# ---------- 2. Стабильный профиль графики ----------
function Set-VdfKey([string]$text, [string]$key, [string]$value) {
    $pattern = '("' + [regex]::Escape($key) + '"\s+)"[^"]*"'
    if ([regex]::IsMatch($text, $pattern)) {
        return [regex]::Replace($text, $pattern, ('${1}"' + $value + '"'))
    }
    $idx = $text.LastIndexOf('}')
    if ($idx -lt 0) { return $text }
    return $text.Insert($idx, "`t`"$key`"`t`t`"$value`"`r`n")
}

function Invoke-SafeProfile {
    if (Test-DotaRunning) { Write-Bad 'Сначала закрой Dota 2 — иначе она перезапишет настройки.'; Pause-Key; return }
    $files = Get-VideoTxtFiles
    if ($files.Count -eq 0) { Write-Bad 'Не нашёл video.txt. Запусти Dota один раз, зайди в настройки графики и выйди.'; Pause-Key; return }

    Write-Title 'Выбери профиль'
    Write-Host '  1) Стабильный   — окно без рамки, средняя графика, без лишних эффектов'
    Write-Host '  2) Минимальный  — всё на минимум, для слабых ПК и перегрева'
    $p = Read-Host 'Номер'
    $low = ($p -eq '2')

    $common = [ordered]@{
        'setting.fullscreen'                   = '0'
        'setting.nowindowborder'               = '1'
        'setting.fullscreen_min_on_focus_loss' = '0'
        'setting.mat_vsync'                    = '0'
        'setting.high_dpi'                     = '0'
    }
    $quality = [ordered]@{
        'setting.r_dota_fxaa'                     = '1'
        'setting.cl_globallight_shadow_mode'      = $(if ($low) { '0' } else { '1' })
        'setting.r_texture_stream_max_resolution' = $(if ($low) { '512' } else { '1024' })
        'setting.r_dota_allow_parallax_mapping'   = '0'
        'setting.r_deferred_height_fog'           = '0'
        'setting.r_deferred_specular'             = '0'
        'setting.r_deferred_specular_bloom'       = '0'
        'setting.r_dota_allow_wind_on_trees'      = '0'
        'setting.dota_ambient_creatures'          = '0'
        'setting.dota_ambient_cloth'              = '0'
        'setting.r_grass_quality'                 = '0'
        'setting.r_dota_cheap_water'              = '1'
        'setting.r_ssao'                          = '0'
        'setting.r_dashboard_render_quality'      = '0'
        'setting.r_dota_normal_maps'              = $(if ($low) { '0' } else { '1' })
        'setting.r_dota_specular'                 = $(if ($low) { '0' } else { '1' })
        'setting.r_dota_bloom'                    = '0'
    }

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    foreach ($f in $files) {
        Copy-Item $f "$f.backup-$stamp" -Force
        $t = Get-Content $f -Raw
        foreach ($k in $common.Keys)  { $t = Set-VdfKey $t $k $common[$k] }
        foreach ($k in $quality.Keys) { $t = Set-VdfKey $t $k $quality[$k] }
        [IO.File]::WriteAllText($f, $t, (New-Object Text.UTF8Encoding $false))
        Write-Ok "Обновлён: $f"
        Write-Info "Копия старого: $f.backup-$stamp"
    }
    Write-Info 'Если какой-то параметр игра не знает, она его просто проигнорирует.'
    Pause-Key
}

function Invoke-RestoreProfile {
    $files = Get-VideoTxtFiles
    foreach ($f in $files) {
        $b = Get-ChildItem "$f.backup-*" -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
        if ($b) { Copy-Item $b.FullName $f -Force; Write-Ok "Восстановлен $f из $($b.Name)" }
        else { Write-Warn "Нет копии для $f" }
    }
    Pause-Key
}

# ---------- 3. Кэш шейдеров ----------
function Invoke-ClearShaderCache {
    if (Test-DotaRunning) { Write-Bad 'Сначала закрой Dota 2.'; Pause-Key; return }
    $la = $env:LOCALAPPDATA
    $dirs = @(
        "$la\D3DSCache", "$la\NVIDIA\DXCache", "$la\NVIDIA\GLCache", "$la\NVIDIA Corporation\NV_Cache",
        "$la\AMD\DxCache", "$la\AMD\DxcCache", "$la\AMD\VkCache", "$la\AMD\GLCache",
        "$la\Intel\ShaderCache"
    )
    $steam = Get-SteamPath
    if ($steam) { $dirs += (Join-Path $steam 'steamapps\shadercache\570') }
    $dota = Get-DotaPath
    if ($dota) {
        $lib = Split-Path (Split-Path (Split-Path $dota))
        $dirs += (Join-Path $lib 'steamapps\shadercache\570')
    }
    $freed = 0
    foreach ($d in ($dirs | Select-Object -Unique)) {
        if (Test-Path $d) {
            $size = (Get-ChildItem $d -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum
            Get-ChildItem $d -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
            $freed += $size
            Write-Ok "Очищено: $d"
        }
    }
    Write-Info ("Освобождено примерно {0:N0} МБ. Первый запуск Dota будет чуть дольше — шейдеры соберутся заново." -f ($freed / 1MB))
    Pause-Key
}

# ---------- 4. Параметры запуска ----------
function Invoke-LaunchOptions {
    Write-Title 'Режим отрисовки'
    Write-Host '  1) DirectX 11 — самый стабильный вариант для большинства (рекомендую)'
    Write-Host '  2) Vulkan     — если на DX11 всё равно вылетает'
    $api = if ((Read-Host 'Номер') -eq '2') { '-vulkan' } else { '-dx11' }

    $hz = (Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Where-Object CurrentRefreshRate | Select-Object -First 1).CurrentRefreshRate
    if (-not $hz -or $hz -lt 60) { $hz = 60 }
    Write-Title 'Ограничение FPS'
    Write-Info "Без лимита видеокарта греется на 100% и чаще сбрасывает драйвер. Предлагаю $hz (частота экрана)."
    $fps = Read-Host "Лимит FPS (Enter = $hz)"
    if (-not ($fps -match '^\d+$')) { $fps = $hz }

    $opts = "$api -novid +fps_max $fps"
    Write-Host ''
    Write-Host "  $opts" -ForegroundColor Green
    try { Set-Clipboard -Value $opts; Write-Ok 'Скопировано в буфер обмена.' } catch {}
    Write-Info 'Steam -> Библиотека -> Dota 2 -> ПКМ -> Свойства -> Общие -> Параметры запуска -> вставить (Ctrl+V).'
    Pause-Key
}

# ---------- 5. TdrDelay ----------
function Invoke-Tdr {
    if (-not (Test-Admin)) { Write-Bad 'Нужны права администратора: закрой окно и запусти run.bat через ПКМ -> «Запуск от имени администратора».'; Pause-Key; return }
    $key = 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers'
    $cur = (Get-ItemProperty $key -ErrorAction SilentlyContinue).TdrDelay
    Write-Title 'Таймаут видеодрайвера (TdrDelay)'
    Write-Info 'Windows сбрасывает видеодрайвер, если тот «думает» дольше 2 секунд — и игра вылетает.'
    Write-Info 'Увеличение до 8 секунд убирает такие вылеты при кратких подвисаниях.'
    Write-Info ("Сейчас: " + $(if ($cur) { "$cur сек" } else { 'по умолчанию (2 сек)' }))
    Write-Host '  1) Поставить 8 секунд'
    Write-Host '  2) Вернуть как было по умолчанию'
    Write-Host '  0) Назад'
    switch (Read-Host 'Номер') {
        '1' { New-ItemProperty $key -Name TdrDelay -Value 8 -PropertyType DWord -Force | Out-Null; Write-Ok 'Готово. Перезагрузи компьютер.' }
        '2' { Remove-ItemProperty $key -Name TdrDelay -ErrorAction SilentlyContinue; Write-Ok 'Вернул по умолчанию. Перезагрузи компьютер.' }
    }
    Pause-Key
}

# ---------- 6. Проверка файлов ----------
function Invoke-Validate {
    Write-Info 'Открываю проверку целостности файлов Dota 2 в Steam...'
    Start-Process 'steam://validate/570'
    Pause-Key
}

# ---------- Меню ----------
while ($true) {
    Clear-Host
    Write-Host ''
    Write-Host '   DOTA 2 GRAPHICS FIX' -ForegroundColor Red
    Write-Host '   лечим вылеты из-за графики' -ForegroundColor DarkGray
    Write-Host ''
    Write-Host '   1) Диагностика — найти причину вылетов'
    Write-Host '   2) Поставить стабильный профиль графики (с резервной копией)'
    Write-Host '   3) Вернуть прошлые настройки графики'
    Write-Host '   4) Очистить кэш шейдеров'
    Write-Host '   5) Подобрать параметры запуска (DX11/Vulkan + лимит FPS)'
    Write-Host '   6) Увеличить таймаут видеодрайвера (TdrDelay, нужен админ)'
    Write-Host '   7) Проверить целостность файлов игры'
    Write-Host '   0) Выход'
    Write-Host ''
    switch (Read-Host '   Выбери пункт') {
        '1' { Invoke-Diagnostics }
        '2' { Invoke-SafeProfile }
        '3' { Invoke-RestoreProfile }
        '4' { Invoke-ClearShaderCache }
        '5' { Invoke-LaunchOptions }
        '6' { Invoke-Tdr }
        '7' { Invoke-Validate }
        '0' { exit }
    }
}
