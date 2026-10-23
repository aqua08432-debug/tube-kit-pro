@echo off
title TubeKit Pro — GitHub & Vercel Push
color 0A

echo.
echo ============================================================
echo   TubeKit Pro — Git Push to GitHub (Triggers Vercel Deploy)
echo ============================================================
echo.

cd /d "C:\Users\DELL\Documents\Antigravity\Youtube Downloder\tube-kit-pro"

:: ── Fix Git Credential Manager helper if broken ──────────────────────────────
git config --global --replace-all credential.helper manager

:: ── Ensure remote points to aqua08432-debug account ──────────────────────────
git remote set-url origin https://aqua08432-debug@github.com/aqua08432-debug/tube-kit-pro.git

echo [1/4] Checking git status...
git status --short
echo.

echo [2/4] Staging any remaining changes...
git add -A
git diff --cached --quiet
if %errorlevel% neq 0 (
    echo [3/4] Creating commit...
    git commit -m "feat: complete 43 YouTube tools, 14 PDF tools, security hardening, and production readiness"
) else (
    echo [3/4] All changes are already committed on branch main.
)
echo.

echo [4/4] Pushing to GitHub (https://github.com/aqua08432-debug/tube-kit-pro.git)...
echo    NOTE: If a GitHub sign-in window appears, sign in with the "aqua08432-debug" GitHub account.
git branch -M main
git push -u origin main
echo.

if %errorlevel% equ 0 (
    echo ============================================================
    echo   SUCCESS! Code pushed to GitHub (aqua08432-debug/tube-kit-pro).
    echo   Vercel will automatically build and deploy from main!
    echo ============================================================
) else (
    echo ============================================================
    echo   PUSH FAILED.
    echo   Make sure you sign in with the "aqua08432-debug" GitHub
    echo   account (or grant "aquacaredigital" collaborator access).
    echo ============================================================
)

echo.
pause
