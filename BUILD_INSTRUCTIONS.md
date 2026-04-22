# Guía de Identidad Visual - EduPlay

Para que tu aplicación se vea profesional en la Play Store, debes reemplazar los iconos y la pantalla de carga (Splash Screen). Capacitor facilita esto con una herramienta automática.

## 1. Requisitos de Imagen
Necesitas solo 2 archivos de alta calidad (preferiblemente PNG de 1024x1024 px):
- **Logo**: Tu icono central (sin bordes redondeados, Android los pone). Guárdalo como `assets/icon-only.png`.
- **Splash**: Una imagen de tu logo con un fondo (puede ser el degradado azul). Guárdalo como `assets/splash.png`.

## 2. Generación Automática
Ejecuta estos comandos en tu terminal una vez tengas las imágenes en la carpeta `assets/`:

```powershell
# Instalar herramienta (si no la tienes)
npm install @capacitor/assets --save-dev

# Generar todos los tamaños para Android
npx capacitor-assets generate --android
```

Esto reemplazará automáticamente todos los archivos en `android/app/src/main/res/` con tu propio logo.

---

# Instrucciones de Compilación Final (.aab)

Para subir a la Play Store, Google ya no acepta archivos .apk, ahora requiere **Android App Bundle (.aab)**.

## Sigue estos pasos en Android Studio:

1. Ve al menú superior: **Build** > **Generate Signed Bundle / APK...**
2. Selecciona **Android App Bundle** y dale a *Next*.
3. **Key store path**: Haz clic en *Create new...* (si es tu primera vez).
    - Guarda este archivo `.jks` en un lugar seguro. **SI LO PIERDES, NO PODRÁS ACTUALIZAR TU APP NUNCA MÁS**.
    - Define una contraseña y un alias (anótalos).
4. Dale a *Next*.
5. Selecciona **release** como la variante de compilación.
6. Haz clic en **Finish**.

Al terminar, Android Studio te mostrará una notificación. Haz clic en **locate** para encontrar tu archivo `.aab`. ¡Ese es el archivo que debes subir a la Google Play Console!
