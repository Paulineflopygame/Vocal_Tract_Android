@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "BUNDLE=%~dp0TractoLab-unsigned.aab"
set "OUTPUT=%~dp0TractoLab-for-Play.aab"
if not exist "%BUNDLE%" (
  echo Extract the whole TractoLab-Google-Play ZIP before running this file.
  goto :failed
)

set "JDK_BIN="
if defined JAVA_HOME if exist "%JAVA_HOME%\bin\jarsigner.exe" set "JDK_BIN=%JAVA_HOME%\bin"
if not defined JDK_BIN for /f "delims=" %%J in ('where jarsigner.exe 2^>nul') do if not defined JDK_BIN set "JDK_BIN=%%~dpJ"
if not defined JDK_BIN if exist "%ProgramFiles%\Android\Android Studio\jbr\bin\jarsigner.exe" set "JDK_BIN=%ProgramFiles%\Android\Android Studio\jbr\bin"
if not defined JDK_BIN goto :missingjdk
if not exist "%JDK_BIN%\keytool.exe" goto :missingjdk

set "STORE=%USERPROFILE%\.tractolab\play-upload.p12"
set "KEY_ALIAS=upload"
if not "%~1"=="" set "STORE=%~f1"
if not "%~2"=="" set "KEY_ALIAS=%~2"
if /i "%KEY_ALIAS%"=="androiddebugkey" (
  echo Choose your Google Play upload key.
  goto :failed
)
set "STORE_PASS_ARG="
set "KEY_PASS_ARG="
if defined TRACTOLAB_STORE_PASSWORD set "STORE_PASS_ARG=-storepass:env TRACTOLAB_STORE_PASSWORD"
if defined TRACTOLAB_KEY_PASSWORD set "KEY_PASS_ARG=-keypass:env TRACTOLAB_KEY_PASSWORD"

if exist "%STORE%" goto :sign
if not "%~1"=="" (
  echo The specified keystore was not found at "%STORE%".
  goto :failed
)
echo A new TractoLab upload key will be saved at "%STORE%".
echo If Play already has an upload key for TractoLab, close this window and run this file with that keystore and alias.
echo Choose a password. Keep the password and a private backup of this keystore for future uploads.
if not exist "%USERPROFILE%\.tractolab" mkdir "%USERPROFILE%\.tractolab"
"%JDK_BIN%\keytool.exe" -genkeypair -storetype PKCS12 -keystore "%STORE%" %STORE_PASS_ARG% -alias "%KEY_ALIAS%" -keyalg RSA -keysize 3072 -sigalg SHA256withRSA -validity 10000 -dname "CN=TractoLab Upload"
if errorlevel 1 goto :failed

:sign
set "WORK=%~dp0.tractolab-sign-%RANDOM%-%RANDOM%"
mkdir "%WORK%" || goto :failed
echo Signing with "%STORE%" and alias "%KEY_ALIAS%".
"%JDK_BIN%\jarsigner.exe" -keystore "%STORE%" %STORE_PASS_ARG% %KEY_PASS_ARG% -digestalg SHA-256 -signedjar "%WORK%\signed.aab" "%BUNDLE%" "%KEY_ALIAS%"
if errorlevel 1 goto :cleanfailed
echo Checking the signature against the upload certificate. Java may ask for the keystore password again.
"%JDK_BIN%\keytool.exe" -exportcert -keystore "%STORE%" %STORE_PASS_ARG% -alias "%KEY_ALIAS%" -file "%WORK%\upload.cer"
if errorlevel 1 goto :cleanfailed
rem Trust only the selected public certificate when verifying a self-signed upload key.
"%JDK_BIN%\keytool.exe" -importcert -noprompt -storetype JKS -keystore "%WORK%\verify.jks" -storepass public-cert -alias "%KEY_ALIAS%" -file "%WORK%\upload.cer"
if errorlevel 1 goto :cleanfailed
"%JDK_BIN%\jarsigner.exe" -verify -strict -storetype JKS -keystore "%WORK%\verify.jks" -storepass public-cert "%WORK%\signed.aab" "%KEY_ALIAS%"
if errorlevel 1 goto :cleanfailed
move /Y "%WORK%\signed.aab" "%OUTPUT%" >nul || goto :cleanfailed
rmdir /s /q "%WORK%"
echo Ready / Listo. Upload this file to Google Play:
echo   "%OUTPUT%"
if not defined CI pause
exit /b 0

:cleanfailed
rmdir /s /q "%WORK%"
goto :failed
:missingjdk
echo Install a JDK 17 or 21 for Windows and set JAVA_HOME or add its bin directory to PATH.
:failed
echo Signing stopped. No new upload bundle was produced.
if not defined CI pause
exit /b 1
