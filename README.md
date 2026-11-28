# TractoLab para Android

[English](README.en.md) · Español

Graba una vocal, abre un archivo o reproduce la demo para ver cómo cambian el tono, los formantes y el modelo tridimensional del tracto vocal. La app incluye el motor de Vocal Tract Lab y funciona sin conexión. El audio se mantiene en memoria mientras la sesión está abierta.

## Uso

La interfaz usa el idioma del dispositivo al iniciarse. Toca el globo **ES** o **EN** de la barra superior y elige **Español**, **English** o **Idioma del dispositivo**. El cambio conserva el audio, la posición y la vista. En Android 13 y versiones posteriores también puedes elegir el idioma en los ajustes de la aplicación. Si el teléfono no usa ninguno de los dos idiomas, se muestra en inglés.

- **Grabar** solicita el permiso de micrófono al pulsarlo. La captura termina al pulsar **Parar**, al salir de la app o al alcanzar 20 segundos. Una toma lo bastante larga se analiza al terminar.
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
| Instalar en un dispositivo conectado | `./gradlew installDebug` | `.\gradlew.bat installDebug` |
| Probar en un dispositivo o emulador | `./gradlew connectedDebugAndroidTest` | `.\gradlew.bat connectedDebugAndroidTest` |

El APK se genera en `app/build/outputs/apk/debug/app-debug.apk`. Las pruebas del motor se ejecutan con `node --test tests/signal.test.cjs` (Node.js 20 o posterior). El flujo **Android** de GitHub Actions compila el APK y ejecuta pruebas en un emulador.

## Origen y licencia

La síntesis, el procesado de señal, los pesos del detector nasal y el renderizado proceden de Chiranjeevi Sagi. La adaptación añade la integración con Android, la interfaz en español e inglés y los controles táctiles. El motor de análisis y sus pesos se incluyen dentro del APK. [Versión original utilizada](https://github.com/chiranjeevi-sagi/vocal-tract-lab/tree/e46e3bca0383676f8e76a459cda023e514e04a70) · [Licencia MIT](LICENSE)
