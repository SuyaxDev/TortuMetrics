# TortuMetrics

Aplicación para registrar métricas de los jugadores del club Tortugas de Alcantarilla.

Para desarrollar, empieza por [CLAUDE.md](CLAUDE.md). Objetivos y tareas: [CHANGELOG.md](CHANGELOG.md).

## Abrir en local

- Rápido: doble clic en `index.html` (usa los datos de `data/players.js`).
- Recomendado (lee `data/players.json`): `npm start` y abre http://localhost:8000

Se necesita internet para cargar PapaParse y SheetJS desde su CDN (importación CSV/Excel).

## Estructura

    index.html         estructura de la página
    styles.css         diseño
    app.js             plantilla, ficha y botones
    js/grades.js       scoreToGrade, scoreToRadius, media
    js/data.js         lectura, validación, exportación, localStorage
    js/radar.js        gráfico SVG
    data/players.json  datos base y nombres de las 6 estadísticas
    data/players.js    copia del JSON para el modo doble clic
    data/players.csv   ejemplo de importación
    photos/            fotos locales

## Columnas del Excel / CSV

Primera hoja, cabecera en la fila 1, una fila por jugador.

| nombre      | dorsal | posicion  | nota      | foto          | saque | recepcion | bloqueo | defensa | colocacion | ataque |
| ----------- | ------ | --------- | --------- | ------------- | ----- | --------- | ------- | ------- | ---------- | ------ |
| Ana Ejemplo | 7      | Receptora | Capitana. | photos/07.jpg | 83    | 80        | 88      | 86      | 84         | 79     |

Obligatorias: `nombre` y las 6 estadísticas (enteros 0–100). El resto pueden quedar vacías.
En CSV vale `;` o `,` como separador.
Una importación sustituye toda la plantilla; si hay algún error no se importa nada.

La media es el promedio de las 6 estadísticas redondeado al entero (x,5 sube);
la letra de la media se calcula sobre ese número redondeado.

## Datos importados y datos base

Lo importado se guarda en ese navegador (`localStorage`) y tiene prioridad hasta pulsar
"Restaurar datos por defecto". No se comparte con otros dispositivos. Para que todos vean
los mismos datos, edita `data/players.json` (y `players.js`, si usas doble clic) o sírvelos desde una API.

## Cambiar las estadísticas

En `data/players.json` (y `players.js`), edita `stats`: siempre 6, con `key` (columna) y `label` (texto visible).
Cambia también las claves de cada jugador. Si tenías datos importados, restaura los datos por defecto.

## Fotos

Copia los archivos en `photos/` y escribe la ruta en la columna `foto` (`photos/07.jpg`), o usa una URL `https://`.
Muchos servidores distinguen mayúsculas en los nombres. Sin foto, se muestran las iniciales.

## Conectar una API o base de datos

Cambia `loadDefaults()` en `js/data.js`:

    const res = await fetch("https://tu-servidor/api/players");
    return await res.json();   // { stats: [...6], players: [...] }

La API debe permitir el origen de la web (CORS). No pongas claves privadas en el JavaScript:
la conexión a la base de datos debe hacerla el servidor. Si hay menores, protege el acceso a sus datos y fotos.

## Apartados

- **Equipo** (`#equipo`): balance, sets, nivel medio de la plantilla y eficacia en partidos.
- **Jugadores** (`#jugadores`): la ficha con radar de cada jugador.
- **Partidos** (`#partidos`): alta, edición y borrado. Cada acción puntúa según `ACTIONS` en `js/importar.js`.
  Se puede importar un partido por archivo (primera hoja, una fila por jugador) con la plantilla.

Los partidos se guardan solo en ese navegador (`localStorage`). Usa "Descargar copia" con regularidad.
Los CSV antiguos (power, jump…) se siguen admitiendo.
