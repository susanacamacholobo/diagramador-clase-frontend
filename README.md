# React + Vite

## IA de texto en este dispositivo

Ejecutá el frontend y el backend de la rama `feat/umlia-en-este-dispositivo`
en tu entorno local. En el chat de un proyecto, elegí **En este dispositivo** en
**IA de texto** y esperá a que el modelo esté listo antes de enviar una consulta
con `@IA`. La primera carga descarga Qwen2.5 1.5B. WebLLM reutiliza los archivos
guardados por el navegador en las próximas sesiones.

La inferencia se ejecuta mediante WebGPU en el navegador que envía la consulta.
El servidor guarda y comparte las preguntas y respuestas en la sala. El modo
abarca consultas de texto. Las notas de voz y las llamadas usan su flujo habitual.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
