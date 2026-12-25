# TortuMetrics

Aplicación para registrar métricas de los jugadores del club Tortugas de Alcantarilla.

Para desarrollar, empieza por [CLAUDE.md](CLAUDE.md). Objetivos y tareas: [CHANGELOG.md](CHANGELOG.md).

## Abrir en local

- Rápido: doble clic en `index.html` (usa los datos de `data/players.js`).
- Recomendado (lee `data/players.json`): `npm start` y abre http://localhost:8000

Se necesita internet para cargar PapaParse y SheetJS desde su CDN (importación CSV/Excel).

## Apartados

- **Equipo** (`#equipo`): resumen de la temporada, MVP de la semana y últimos partidos.
- **Jugadores** (`#jugadores`): ficha con estadísticas y radar de cada jugador.
- **Partidos** (`#partidos`): anotación en directo, alta a mano o desde Excel, y copias.

Para editar hay que entrar con `admin` / `admin`. Es un acceso provisional y no protege los datos: no publiques la web con datos reales.

## Excel o CSV de jugadores

Primera hoja, cabecera en la fila 1, una fila por jugador. En CSV vale `;` o `,` como separador.

- **Obligatoria:** `nombre`.
- **Opcionales:** `dorsal`, `posicion`, `nota`, `foto`, `id`.
- Para corregir un nombre sin perder su historial, edita la plantilla descargada y conserva la columna `id`.
- **Notas base:** `saque`, `recepcion`, `bloqueo`, `defensa`, `colocacion` y `ataque`, enteros de 0 a 100. Deben estar las seis columnas o ninguna. Son el punto de partida de la nota; sin ellas se usa 50. También se pueden cambiar en la ficha.

Una importación sustituye toda la plantilla. Si hay algún error, no se importa nada. Los CSV antiguos (power, jump…) se siguen admitiendo.

## Datos y copias

Todo se guarda solo en ese navegador (`localStorage`). Usa «Descargar copia» con regularidad: incluye la plantilla, los partidos y los ajustes.

La estructura del código, las puntuaciones y las normas de compatibilidad están en [CLAUDE.md](CLAUDE.md).
