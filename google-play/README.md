# TractoLab for Google Play · TractoLab para Google Play

## English

In Play Console, open **App content → Privacy policy** and enter the public URL for the [TractoLab privacy policy](https://github.com/Paulineflopygame/Vocal_Tract_Android/blob/main/app/src/main/assets/privacy/README.md). Keep the contact email in the store listing’s **App support** section current so users can send private requests.

1. Extract the entire **TractoLab-Google-Play** artifact. With a Windows JDK 17 or 21 installed, double-click **Sign-TractoLab.cmd**. If TractoLab already has a registered upload key, run `.\Sign-TractoLab.cmd "D:\Keys\existing.jks" my-alias` in PowerShell with that file and alias.
2. For a first upload, the helper creates `%USERPROFILE%\.tractolab\play-upload.p12` with alias `upload`. Java prompts for the password as it creates the key, signs the bundle and reads the certificate. Keep a private backup of the keystore and its password. Future runs reuse this key.
3. When the helper prints **Ready / Listo**, upload **TractoLab-for-Play.aab** to the **Internal testing** release in Play Console. Each new bundle you upload after an accepted release needs a higher `versionCode` in `app/build.gradle`.

If you built `:app:bundleRelease` locally, copy `app/build/outputs/bundle/release/app-release.aab` beside the helper as `TractoLab-unsigned.aab`. On macOS or Linux with an existing upload key, run `jarsigner -keystore /path/to/upload.jks -signedjar TractoLab-for-Play.aab TractoLab-unsigned.aab my-alias`.

## Español

En Play Console, abre **Contenido de la aplicación → Política de privacidad** e introduce la URL pública de la [política de privacidad de TractoLab](https://github.com/Paulineflopygame/Vocal_Tract_Android/blob/main/app/src/main/assets/privacy/README.md). Mantén actualizado el correo de asistencia de la ficha para que las consultas privadas lleguen a la dirección correcta.

1. Extrae todo el artefacto **TractoLab-Google-Play**. Con un JDK 17 o 21 instalado en Windows, haz doble clic en **Sign-TractoLab.cmd**. Si TractoLab ya tiene una clave de subida registrada, ejecuta `.\Sign-TractoLab.cmd "D:\Claves\existente.jks" mi-alias` en PowerShell con ese archivo y su alias.
2. En la primera subida, el asistente crea `%USERPROFILE%\.tractolab\play-upload.p12` con el alias `upload`. Java pide la contraseña al crear la clave, firmar el bundle y leer el certificado. Conserva una copia privada del almacén y su contraseña. El asistente reutiliza esa clave en las próximas versiones.
3. Cuando veas **Ready / Listo**, sube **TractoLab-for-Play.aab** a la versión de **Pruebas internas** en Play Console. Cada nuevo bundle que subas después de que Play acepte una versión necesita un `versionCode` mayor en `app/build.gradle`.

Si has compilado `:app:bundleRelease` en tu equipo, copia `app/build/outputs/bundle/release/app-release.aab` junto al asistente con el nombre `TractoLab-unsigned.aab`. En macOS o Linux, con una clave de subida existente, ejecuta `jarsigner -keystore /ruta/al/almacen.jks -signedjar TractoLab-for-Play.aab TractoLab-unsigned.aab mi-alias`.

## Optional GitHub signing · Firma opcional en GitHub

Under **Settings → Secrets and variables → Actions**, add the repository secrets below. En **Settings → Secrets and variables → Actions**, añade estos secretos al repositorio.

| Actions secret | Value | Valor |
| --- | --- | --- |
| `PLAY_UPLOAD_KEYSTORE_BASE64` | Upload keystore file encoded as Base64 | Archivo del almacén de subida codificado en Base64 |
| `PLAY_UPLOAD_KEY_ALIAS` | Upload key alias | Alias de la clave de subida |
| `PLAY_UPLOAD_STORE_PASSWORD` | Keystore password | Contraseña del almacén |
| `PLAY_UPLOAD_KEY_PASSWORD` | Private key password, if different | Contraseña de la clave privada, si es distinta |

To copy the default keystore as Base64 in PowerShell, use the command below. Para copiar el almacén predeterminado como Base64 en PowerShell, ejecuta este comando.

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\.tractolab\play-upload.p12")) | Set-Clipboard
```

Open **Actions → Android → Run workflow**, choose `main` and select **Sign with the configured Google Play upload key**. Download **TractoLab-Google-Play-Signed**, extract it and upload **TractoLab-for-Play.aab**. Only this manual run uses the configured credentials.

Abre **Actions → Android → Run workflow**, elige `main` y marca **Sign with the configured Google Play upload key**. Descarga **TractoLab-Google-Play-Signed**, extráelo y sube **TractoLab-for-Play.aab**. Solo esta ejecución manual utiliza las credenciales configuradas.
