@echo off
REM ================================================================
REM  Supabase Edge Functions Deploy Script
REM  Нужен Personal Access Token (sbp_...) с:
REM  https://supabase.com/dashboard/account/tokens
REM ================================================================

SET PROJECT_REF=uxjlhghytiysdtneiota
SET SUPABASE_CLI=%~dp0supabase.exe

REM Проверяем CLI
if not exist "%SUPABASE_CLI%" (
    echo [ERROR] supabase.exe не найден в scripts/
    pause
    exit /b 1
)

REM Переходим в корень проекта
cd /d "%~dp0.."

REM Получаем токен
echo.
echo ================================================================
echo  Получи Personal Access Token на:
echo  https://supabase.com/dashboard/account/tokens
echo  Нажми "Generate new token", скопируй (sbp_...)
echo ================================================================
echo.
SET /P ACCESS_TOKEN=Вставь токен (sbp_c777f56853ad5b03bdac6cf2f2e7231a8863199c):

REM Логин
echo.
echo [STEP 1/7] Логин в Supabase...
"%SUPABASE_CLI%" login --token %ACCESS_TOKEN% --no-browser
if errorlevel 1 (
    echo [ERROR] Логин не удался. Проверь токен.
    pause
    exit /b 1
)

REM Устанавливаем secrets для Edge Functions
echo.
echo [STEP 2/7] Установка secrets...
"%SUPABASE_CLI%" secrets set --project-ref %PROJECT_REF% ^
  OTP_API_BASE_URL=https://68bafc6d1e302.myxvest1.ru/checkpassword/api.php ^
  VITE_FIREBASE_PROJECT_ID=asialog-2aa38 ^
  FIREBASE_PROJECT_ID=asialog-2aa38 2>&1

echo.
echo [STEP 3/7] Деплой telegram-login...
"%SUPABASE_CLI%" functions deploy telegram-login --project-ref %PROJECT_REF% --no-verify-jwt --use-api
if errorlevel 1 (echo [WARN] telegram-login: ошибка деплоя) else (echo [OK] telegram-login deployed)

echo.
echo [STEP 4/7] Деплой profile-sync...
"%SUPABASE_CLI%" functions deploy profile-sync --project-ref %PROJECT_REF% --no-verify-jwt --use-api
if errorlevel 1 (echo [WARN] profile-sync: ошибка деплоя) else (echo [OK] profile-sync deployed)

echo.
echo [STEP 5/7] Деплой sign-document...
"%SUPABASE_CLI%" functions deploy sign-document --project-ref %PROJECT_REF% --no-verify-jwt --use-api
if errorlevel 1 (echo [WARN] sign-document: ошибка деплоя) else (echo [OK] sign-document deployed)

echo.
echo [STEP 6/7] Деплой upload-document...
"%SUPABASE_CLI%" functions deploy upload-document --project-ref %PROJECT_REF% --no-verify-jwt --use-api
if errorlevel 1 (echo [WARN] upload-document: ошибка деплоя) else (echo [OK] upload-document deployed)

echo.
echo [STEP 7/7] Деплой get-signed-url...
"%SUPABASE_CLI%" functions deploy get-signed-url --project-ref %PROJECT_REF% --no-verify-jwt --use-api
if errorlevel 1 (echo [WARN] get-signed-url: ошибка деплоя) else (echo [OK] get-signed-url deployed)

echo.
echo ================================================================
echo  ГОТОВО! Все Edge Functions задеплоены.
echo  Проверь: https://supabase.com/dashboard/project/%PROJECT_REF%/functions
echo ================================================================
pause
