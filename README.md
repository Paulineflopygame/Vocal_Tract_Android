# TractoLab para Android

[English](README.en.md) · Español

Graba una vocal, abre un archivo o reproduce la demo para ver cómo cambian el tono, los formantes y el modelo tridimensional del tracto vocal. La app incluye el motor de Vocal Tract Lab y funciona sin conexión. Las tomas del micrófono se guardan en el dispositivo como archivos WAV sin comprimir. El audio importado se analiza en memoria.

La [política de privacidad](app/src/main/assets/privacy/README.md#español) también está disponible sin conexión en **Guía → Política de privacidad**.

## Uso

Por defecto, la interfaz sigue el primer idioma compatible del dispositivo y se actualiza al volver de Ajustes. Toca el globo **ES** o **EN** de la barra superior y elige **Español**, **English** o **Idioma del dispositivo**. El cambio conserva el audio, la posición y la vista. En Android 13 y versiones posteriores también puedes elegir el idioma en los ajustes de la aplicación. Si el teléfono no usa ninguno de los dos idiomas, se muestra en inglés.

- **Grabar** solicita el permiso de micrófono al pulsarlo. La captura termina al pulsar **Parar**, al salir de la app o al alcanzar 20 segundos. El contador empieza cuando llegan las primeras muestras. Si denegaste el permiso, pulsa **Ajustes de la app** en el aviso para activarlo. Si Android ha silenciado el micrófono, revisa el acceso en los ajustes rápidos.
- En **Grabaciones** puedes volver a abrir una toma para escucharla y analizarla, o pulsar **Compartir** para enviar el WAV original. Los WAV nuevos aparecen en **Archivos → Recordings → TractoLab** en Android 12 o posterior y en **Music → TractoLab** en Android 8–11. Las grabaciones anteriores de Music siguen en su sitio y en la lista. Android 8 y 9 solicitan una vez el permiso opcional de almacenamiento. Si Android rechaza la carpeta Recordings, TractoLab prueba con Music y, en último caso, con el almacenamiento privado. Cada fila indica la ubicación real. Usa **Guardar copia** antes de desinstalar para conservar esos archivos privados. También se guardan las tomas breves y silenciosas.
- **Abrir audio** usa el selector de archivos de Android. Admite WAV, MP3, M4A, OGG y FLAC según los códecs de Android System WebView. En archivos largos se analizan los primeros 20 segundos.
- **Demo** sintetiza las vocales a, i, u, e y o y una secuencia con sonidos nasales. Puedes reproducir a 1×, ½×, ¼× o ⅒× y activar el bucle.
- Arrastra para girar el modelo. Usa dos dedos para acercar o desplazar la cámara. Elige entre rayos X, corte sagital o solo tracto, o encuadra la cabeza, el perfil o la laringe.
- Toca o arrastra sobre la onda y el espectrograma para explorar un instante. Pellizca para ampliar o desplazar la ventana temporal. Los botones **−10 ms**, **+10 ms** y **Todo** permiten recorrerla con precisión.
- Las gráficas muestran el modelo de los pliegues vocales a cámara lenta, el espectro con su envolvente y armónicos, el área del tubo y el mapa vocálico F1–F2. La **Guía** explica cómo leerlos.

El tono y los formantes se estiman a partir del sonido. La posición de la lengua, el velo y los pliegues es una reconstrucción pedagógica. Varias configuraciones anatómicas pueden producir una señal parecida.

## Compilar e instalar

Abre el proyecto con Android Studio o usa el wrapper incluido. Requiere JDK 17, Android SDK Platform 36 y Build Tools 35.0.0. La app admite Android 8.0 (API 26) en adelante con Android System WebView actualizado.

| Operación | Linux o macOS | Windows (PowerShell) |
| --- | --- | --- |
| Compilar el APK de prueba | `./gradlew assembleDebug` | `.\gradlew.bat assembleDebug` |
| Compilar el app bundle de publicación sin firmar | `./gradlew :app:bundleRelease` | `.\gradlew.bat :app:bundleRelease` |
| Instalar en un dispositivo conectado | `./gradlew installDebug` | `.\gradlew.bat installDebug` |
| Probar en un dispositivo o emulador | `./gradlew connectedDebugAndroidTest` | `.\gradlew.bat connectedDebugAndroidTest` |

El APK se genera en `app/build/outputs/apk/debug/app-debug.apk`. Las pruebas del motor se ejecutan con `node --test tests/signal.test.cjs` (Node.js 20 o posterior). El flujo **Android** de GitHub Actions compila el APK y ejecuta pruebas en un emulador.

## Probar con Google Play

1. Abre una [ejecución correcta del flujo Android](https://github.com/Paulineflopygame/Vocal_Tract_Android/actions/workflows/android.yml). En **Artifacts**, descarga **TractoLab-Google-Play** y extrae el ZIP en Windows.
2. Con un JDK 17 o 21 instalado, haz doble clic en `Sign-TractoLab.cmd`. En la primera subida, elige una contraseña y guarda una copia privada de `%USERPROFILE%\.tractolab\play-upload.p12`. Si ya registraste una clave de subida para TractoLab, utiliza ese almacén y su alias como indica la [guía de firma](google-play/README.md).
3. En Play Console, abre **TractoLab → Pruebas → Pruebas internas → Crear versión** y sube **`TractoLab-for-Play.aab`** desde la carpeta extraída.

Al compilar en tu equipo, Gradle escribe el bundle sin firmar en `app/build/outputs/bundle/release/app-release.aab`. La [guía de firma](google-play/README.md) también cubre la compilación local, macOS/Linux y la firma automática en GitHub Actions.

## Origen y licencia

Vocal Tract Lab aporta el procesado de señal, la anatomía generada en WebGL y la demo sintetizada bajo licencia MIT. El icono, los vectores de la interfaz, las traducciones y la integración con Android se distribuyen con la misma licencia. La app utiliza las API locales de micrófono, almacenamiento y compartición de Android. El dispositivo proporciona WebView y las fuentes. Cada persona elige cuándo y con quién comparte sus grabaciones.

La versión 1.2 sustituye los pesos del detector nasal original. Su autor los ajustó con la muestra TIMIT de NLTK, catalogada por NLTK bajo CC BY-NC-SA 3.0. Los pesos de esta versión se generan exclusivamente con voz sintética. Puedes reproducir el modelo, bajo licencia MIT, con `node tools/generate-nasal-model.cjs`. Estima /m/, /n/ y /ŋ/. Su precisión en habla humana está pendiente de evaluación.

Los textos completos se incluyen en **Guía → Licencias de código abierto**. [Versión original utilizada](https://github.com/chiranjeevi-sagi/vocal-tract-lab/tree/e46e3bca0383676f8e76a459cda023e514e04a70) · [Licencia MIT](LICENSE) · [Avisos sobre componentes y recursos](app/src/main/assets/NOTICES.txt) · [Licencias de los conjuntos de NLTK](https://github.com/nltk/nltk_data/blob/gh-pages/DATASET-LICENSES.md)
