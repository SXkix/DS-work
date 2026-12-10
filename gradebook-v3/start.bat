@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 成绩分析

set "PY="
where py >nul 2>nul && set "PY=py -3"
if defined PY goto run
where python >nul 2>nul && set "PY=python"
if defined PY goto run
goto nopython

:run
echo.
echo   成绩分析 正在启动...
echo   浏览器会自动打开 http://127.0.0.1:8767/
echo   关闭本窗口即停止服务（数据已保存）
echo.
%PY% server.py
if errorlevel 2 exit /b 0
echo.
echo 服务已停止。
pause
exit /b 0

:nopython
echo.
echo 没有找到 Python 3。
echo 请先安装 Python 3（安装时勾选 Add to PATH），再双击本文件。
echo.
pause
exit /b 1
