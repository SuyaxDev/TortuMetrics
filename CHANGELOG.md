# Registro del proyecto

Objetivos, historial y tareas pendientes de Radar Equipo. Las normas de trabajo están en [CLAUDE.md](CLAUDE.md).

## Objetivos acordados

Entrevista inicial del 25/12/2026.

**Primera versión publicada: enero de 2027.** Debe incluir login con datos compartidos, apuntes privados, radar mixto y anotación en directo.

| Tema                | Decisión                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| Arquitectura        | HTML/CSS/JS sin build, desplegado en Vercel                                                                     |
| Datos               | Supabase con login obligatorio, también para consultar                                                          |
| Usuarios            | El cuerpo técnico edita. Los jugadores ven los datos de todo el equipo, sin editar                              |
| Apuntes             | Sección sobre los jugadores, visible solo para el cuerpo técnico                                                |
| Campo `nota` actual | Deja de verse en la ficha y pasa a ser el primer apunte privado                                                 |
| Privacidad          | Jugadores reales y adultos. Ningún dato real en el repositorio                                                  |
| Radar               | Mixto: nota base más partidos de toda la temporada, con más peso cuantas más acciones                           |
| Partidos            | Una fila por jugador, como ahora, más los parciales de cada set                                                 |
| Anotación           | Excel después del partido y pantalla en directo para móvil o tablet                                             |
| Trabajo en equipo   | GitHub, una rama y un PR revisado por tarea. Sin responsables fijos; tareas divididas para trabajar en paralelo |
| Idioma              | Código y commits en inglés. Interfaz, documentación y claves de datos en español                                |
| Herramientas        | Playwright, ESLint, Prettier, Live Server, GitHub Pull Requests, Markdown + Mermaid y Lighthouse                |

## Qué falta por hacer

Estados: `Pendiente`, `En curso` (con enlace al PR) y `Hecha`.

### Primera versión

| ID  | Tarea                                                                                                                          | Depende de | Estado                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | ---------- | ------------------------------------------------------------------ |
| T1  | Repositorio: Git, `.gitignore`, GitHub, protección de `main`                                                                   | —          | En curso: subido a GitHub; falta confirmar la protección de `main` |
| T2  | Pruebas: herramientas, formato inicial del código, archivo de prueba con errores y corrección de lo que falle en la app actual | T1         | Hecha                                                              |
| T3  | ID fijo por jugador, con migración de los partidos guardados por nombre                                                        | T2         | Pendiente                                                          |
| T4  | Supabase: tablas, roles y permisos (RLS), con pruebas de acceso                                                                | T1         | Pendiente                                                          |
| T5  | Login y paso de `localStorage` a Supabase, con importación de los datos existentes y fotos en almacenamiento privado           | T3, T4     | Pendiente                                                          |
| T6  | Radar mixto: cálculo y explicación en la ficha                                                                                 | T3         | Pendiente                                                          |
| T7  | Parciales por set en el formulario y en las copias                                                                             | T3         | Pendiente                                                          |
| T8  | Apuntes privados y traslado del campo `nota`                                                                                   | T5         | Pendiente                                                          |
| T9  | Anotación en directo, resistente a cortes de conexión                                                                          | T5         | Pendiente                                                          |
| T10 | Publicación en Vercel: vistas previas, Lighthouse y prueba completa con cada rol                                               | T5 a T9    | Pendiente                                                          |

**En paralelo:** T2 y T4 al terminar T1; T6 y T7 al terminar T3, junto a T5 si se coordinan los cambios en `js/equipo.js`; T8 y T9 al terminar T5.

### Por decidir

- **Fórmula del radar mixto (T6).** Propuesta: llevar la media de puntos por acción a una escala de 0 a 100, entre la peor y la mejor acción del fundamento, y combinarla así: `(base × K + partidos × n) / (K + n)`. `n` son las acciones registradas y `K` indica cuántas acciones hacen falta para que los partidos pesen lo mismo que la base. Falta fijar `K`.
- **Altas de usuarios (T5).** Propuesta: solo por invitación del cuerpo técnico, sin registro abierto.
- **Planes de GitHub, Vercel y Supabase (T1, T4, T10).** Comprobar los límites de los planes gratuitos con un repositorio privado y varios colaboradores: protección de ramas, despliegues y pausas por inactividad.

### Limitaciones conocidas

- Renombrar a un jugador separa su historial de partidos (T3).
- «Descargar copia» incluye los partidos, pero no los jugadores.
- La importación de jugadores avisa si no son exactamente 18 (`EXPECTED_PLAYERS` en `js/data.js`).
- Los partidos no modifican todavía el radar de los jugadores (T6).
- Los datos no se comparten entre dispositivos (T5).

## Qué se ha hecho

### 25/12/2026: traspaso y documentación

- Revisado todo el código, sin modificarlo.
- Hecha la entrevista inicial y fijados los objetivos.
- Creados `CLAUDE.md` y `CHANGELOG.md`.
- Creado el repositorio Git local, con `.gitignore` para credenciales, fotos y copias de partidos (T1).
- Probados en navegador, en escritorio y móvil: crear, editar y borrar partidos, Excel con errores, plantilla, copias, migración de partidos antiguos y CSV de jugadores antiguo (T2).
- Corregido: un número no válido se guardaba si se cambiaba de fundamento antes de guardar el partido.
- Recreado `tests/fixtures/partido-prueba-con-errores.xlsx`. Tiene 7 errores: el traspaso hablaba de 6, pero enumeraba 7.
- Formateado todo el código con Prettier.
- Instalados y configurados Playwright, ESLint y Prettier, con una prueba básica de los tres apartados en escritorio y móvil (T2).
- Añadida la puesta en marcha al principio de `CLAUDE.md`.
- El servidor de desarrollo pasa a ser `http-server`: el de Python rechazaba conexiones con varias páginas a la vez y las pruebas fallaban al azar.

### Sesión anterior, con otro agente

Resumen tomado del traspaso. Entonces solo se comprobaron la sintaxis y un caso pequeño del lector de Excel.

- **Fase 1, voleibol:** métricas renombradas a Saque, Recepción, Bloqueo, Defensa, Colocación y Ataque, con compatibilidad para archivos antiguos. Apartados Equipo, Jugadores y Partidos. Guardado en `localStorage` y copias de partidos.
- **Fase 2, puntuación:** cada fundamento tiene sus acciones y puntos. Los partidos antiguos (buenas/errores) se convierten automáticamente.
- **Fase 3, Excel de partido:** plantilla, importación y corrección en pantalla de columnas desconocidas, valores no válidos, jugadores desconocidos, dorsales que no coinciden y jugadores repetidos.
