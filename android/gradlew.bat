@echo off
setlocal
if not exist "%~dp0gradle\wrapper\gradle-wrapper.jar" (
  py -3 "%~dp0..\tools\prepare_android.py"
  if errorlevel 1 exit /b 1
)
set "RUNJAVA=java.exe"
if defined JAVA_HOME set "RUNJAVA=%JAVA_HOME%\bin\java.exe"
"%RUNJAVA%" -classpath "%~dp0gradle\wrapper\gradle-wrapper.jar" org.gradle.wrapper.GradleWrapperMain %*
exit /b %errorlevel%

