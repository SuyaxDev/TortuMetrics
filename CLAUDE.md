# Radar Equipo: guía para Claude

Web de estadísticas de un equipo de voleibol. Lee este archivo y [CHANGELOG.md](CHANGELOG.md) (objetivos, estado y tareas) antes de tocar nada.

## Puesta en marcha

Hazlo una vez en cada equipo nuevo. Si eres Claude, comprueba primero qué está ya instalado y pide permiso antes de instalar programas.

1. **Instala Git y Node.js LTS.** En Windows, Node se instala así; después abre una terminal nueva:

   ```powershell
   winget install --id OpenJS.NodeJS.LTS --exact --source winget
   ```

2. **Descarga el proyecto** y entra en su carpeta:

   ```powershell
   git clone https://github.com/SuyaxDev/TortuMetrics.git
   ```

   ```powershell
   cd TortuMetrics
   ```

3. **Instala las herramientas** (ESLint, Prettier, Playwright y el servidor local) con las versiones de `package-lock.json`:

   ```powershell
   npm ci
   ```

4. **Descarga el navegador de pruebas:**

   ```powershell
   npx playwright install chromium
   ```

5. **Comprueba que todo funciona:** ambos comandos deben terminar sin errores.

   ```powershell
   npm run lint
   ```

   ```powershell
   npm test
   ```

6. **Extensiones de VS Code:** al abrir la carpeta, acepta las recomendadas (`.vscode/extensions.json`).

Si PowerShell bloquea `npm` por la política de ejecución, usa `npm.cmd` y `npx.cmd`.

| Comando                        | Para qué                                             |
| ------------------------------ | ---------------------------------------------------- |
| `npm start`                    | Abrir la web en http://localhost:8000                |
| `npm run lint`                 | Buscar fallos de JavaScript                          |
| `npm test`                     | Probar la web en Chromium, tamaño escritorio y móvil |
| `npm run format -- archivo.js` | Dar formato a los archivos indicados                 |

Estas herramientas son solo de desarrollo: la web publicada sigue sin build. No uses `python -m http.server` para las pruebas, porque rechaza conexiones cuando se cargan varias páginas a la vez.

Después, sigue el [flujo de trabajo](#flujo-de-trabajo).

## Estado y destino

- **Hoy:** web estática con los datos en `localStorage`, directo para un anotador y tarjeta MVP. El acceso `admin`/`admin` no es seguridad real.
- **Acordado, aún sin construir:** Supabase con cuentas, apuntes privados, notas que evolucionan desde una base y anotación entre varias personas.
- **Despliegue:** Vercel, sin build. Esta carpeta es la raíz del repositorio.

No des por hecho que algo acordado ya existe: compruébalo en el código y en el `CHANGELOG.md`.

## Arquitectura

HTML, CSS y JavaScript sin framework ni módulos ES. Cada archivo de `js/` es una función autoejecutada que publica un objeto en `window`. El orden de los `<script>` en `index.html` importa.

| Archivo          | Global     | Responsabilidad                                                                                      |
| ---------------- | ---------- | ---------------------------------------------------------------------------------------------------- |
| `js/grades.js`   | `Grades`   | Nota 0–100 a letra, radio y media. Única fuente de verdad de las letras                              |
| `js/data.js`     | `Data`     | Leer, validar, exportar y guardar jugadores. No toca la interfaz                                     |
| `js/radar.js`    | `Radar`    | Gráfico SVG de 6 ejes                                                                                |
| `js/importar.js` | `Importer` | `ACTIONS` (puntuación), plantilla e importación de partidos con corrección                           |
| `js/notas.js`    | `Ratings`  | Notas desde los partidos y pesos por posición                                                        |
| `js/login.js`    | `Auth`     | Acceso provisional de edición, hasta T5                                                              |
| `js/vistas.js`   | `Views`    | Portada, MVP de la semana, ficha y temporadas                                                        |
| `js/directo.js`  | `Live`     | Anotación en directo y vista de solo lectura de un partido                                           |
| `js/tarjeta.js`  | `MvpCard`  | Tarjeta de MVP para stories, dibujada en un canvas                                                   |
| `js/equipo.js`   | `Team`     | Guardar partidos, formulario manual y navegación (`#equipo`, `#jugadores`, `#partidos`, `#ver-<id>`) |
| `app.js`         | ninguno    | Arranque, lista y ficha de jugadores                                                                 |

`data/players.json` y `data/players.js` contienen lo mismo: si cambias uno, cambia el otro. El segundo permite abrir `index.html` con doble clic. PapaParse y SheetJS se cargan desde CDN con versión fija, así que hace falta internet.

## Métricas y puntuación

Son siempre 6 fundamentos. La fuente de verdad es `ACTIONS` en `js/importar.js`:

| Clave        | Acciones, en el orden en que se guardan                      |
| ------------ | ------------------------------------------------------------ |
| `saque`      | Ace +1, Dentro 0, Fuera −1                                   |
| `recepcion`  | Doble positiva +2, Positiva +1, Negativa −1, Fuera o ace −2  |
| `bloqueo`    | Punto directo +2, Toque +1, Blockout −1                      |
| `defensa`    | Con continuación +1, Sin continuación 0, Error −1            |
| `colocacion` | Punto o atacante solo +1, Bien 0, Error o no puede atacar −1 |
| `ataque`     | Punto +1, Continuidad 0, Error −1, Bloqueado −1              |

Se guardan **recuentos**, nunca puntos: los puntos se calculan al mostrar.

## Compatibilidad: no romper

Hay archivos de usuarios con estos formatos. Si un cambio los afecta, añade una migración y una prueba.

1. **Claves de datos en español** (`saque`, `fecha`, `rival`, `jugadores`…). Están en los Excel, las copias y `localStorage`; no se traducen.
2. **Orden de `ACTIONS`.** Los recuentos se guardan por posición. Reordenar, insertar o quitar acciones corrompe los partidos ya grabados. Añadir una al final es seguro, como se hizo con «Bloqueado»; los partidos antiguos tienen un recuento menos.
3. **Textos de `ACTIONS` y `label`.** Forman las cabeceras del Excel de partido (`Saque: Ace`). Si cambia un texto, hay que seguir aceptando el anterior.
4. **CSV de jugadores antiguos:** `power`→`saque`, `jump`→`recepcion`, `stamina`→`bloqueo`, `strategy`→`defensa`, `technique`→`colocacion`, `speed`→`ataque` (`OLD` en `js/data.js`).
5. **Partidos sin `v: 2`:** guardaban `[buenas, errores]`. `upgrade()` en `js/equipo.js` los convierte a la mejor y la peor acción.
6. **Claves de `localStorage`:** `radar-equipo:v1` (jugadores) y `radar-equipo:partidos:v1` (partidos).

Formato de un partido, igual en la copia JSON (que es una lista de partidos). Los anotados en directo añaden `live`, `sets`, `score`, `rotation`, `serving`, `rallies` y `notas`; los demás no los tienen, así que no des por hecho que existen:

```json
{
  "v": 2,
  "id": "1766700000000",
  "fecha": "2026-12-20",
  "rival": "Rival",
  "lugar": "Local",
  "favor": 3,
  "contra": 1,
  "jugadores": { "Álex Moreno": { "saque": [2, 5, 1] } }
}
```

Los partidos identifican al jugador por su nombre, así que renombrarlo separa su historial. Se resolverá con un ID fijo (tarea T3).

## Privacidad y permisos

Los jugadores serán personas reales.

- **El repositorio de GitHub es público. Nunca subas** nombres, fotos, notas ni copias reales. `data/` solo lleva datos ficticios.
- **Sin cuenta** no se ve nada, tampoco el directo.
- **Técnicos:** leen y editan todo. **Jugadores:** leen los datos de todo el equipo y no editan.
- **Apuntes y notas tácticas de los partidos:** solo los ve el cuerpo técnico. Van en tablas propias y el permiso lo aplica la base de datos (RLS). Ocultarlos en la interfaz no basta.
- El acceso `admin`/`admin` no protege nada. No metas datos reales en una versión publicada hasta terminar T5.
- Las capturas de referencia contienen nombres reales y pertenecen a otra aplicación. No las subas ni copies su marca.
- El campo `nota` actual pasará a ser un apunte privado. No debe llegar a la ficha ni a respuestas que reciban los jugadores.
- En el navegador solo puede ir la clave pública de Supabase, nunca la `service_role`.
- Toda tabla nueva se crea con RLS activado y con una prueba como jugador y otra sin sesión.

## Convenciones

- **En inglés:** nombres de variables, funciones y archivos nuevos, comentarios nuevos, ramas, commits y títulos de PR.
- **En español:** interfaz, documentación y claves de datos.
- El código actual tiene comentarios y nombres de archivo en español. No los traduzcas en bloque; hazlo solo donde ya estés trabajando.
- Inserta datos de usuario con `textContent` o `append`, nunca con `innerHTML`.
- No añadas dependencias, build ni framework sin acordarlo antes.

## Flujo de trabajo

1. Elige en el `CHANGELOG.md` una tarea cuyas dependencias estén hechas. No hay responsables fijos.
2. Mira las ramas y los PR abiertos para no repetir trabajo ni tocar los mismos archivos.
3. Crea una rama desde `main` (`feat/…`, `fix/…`, `docs/…`) y abre pronto un PR en borrador: así los demás ven que la tarea está en curso.
4. Una tarea por PR. Commits en inglés con prefijo, por ejemplo `feat: add set scores`.
5. Prueba el cambio en el navegador y actualiza el `CHANGELOG.md` en el mismo PR.
6. Otra persona lo revisa antes de fusionar. No se sube nada directamente a `main`.

### Cómo actualizar CHANGELOG.md

- Al terminar, cambia el estado de la tarea a `Hecha` y añade una línea en «Qué se ha hecho», con lo más reciente arriba.
- Escribe solo lo que hayas comprobado. Si algo quedó sin probar, dilo.
- Los hallazgos nuevos van al backlog. Si se cambia un objetivo, actualiza la decisión e indica la fecha.
- Si hay conflicto al fusionar, conserva las entradas de ambos lados.

## Antes de dar algo por terminado

- `npm run lint` y `npm test` pasan. Si añades una función, añade su prueba en `tests/`.
- La web se ve bien en tamaño móvil y escritorio.
- Importar, corregir, guardar, editar y borrar un partido sigue funcionando.
- `tests/fixtures/partido-prueba-con-errores.xlsx` detecta sus 7 errores y permite corregirlos.
- Las copias y los CSV antiguos se siguen importando.

Pasa Lighthouse (en las herramientas de desarrollo de Chrome) antes de cada versión.

Formatea con Prettier los archivos que cambies.
