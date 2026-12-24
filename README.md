# STILLPOINT — El punto quieto

*El mundo se detiene. Tú sigues avanzando.*

Arcade web vertical de precisión temporal. Una esfera de latón avanza sola por un único eje
y atraviesa mecanismos de relojería. No puedes girar, saltar ni esquivar: solo puedes
**detener el tiempo del mundo** mientras la esfera sigue avanzando despacio.

- **Mantén pulsado** (clic izquierdo, barra espaciadora o dedo): el mundo se congela, la esfera
  avanza al 15 % y el anillo de energía se consume.
- **Suelta**: los mecanismos vuelven a moverse.
- **Near-miss**: pasa muy cerca de un mecanismo con el tiempo en marcha para ganar puntos,
  subir la racha de precisión y recuperar energía.
- `Esc` / `P`: pausa.

Hecho con TypeScript, Canvas 2D, Web Audio API y Vite. Sin motores, sin dependencias de
ejecución, sin recursos externos: todo el arte y el sonido son procedurales.

---

## 1. Ejecutar en local

Requisitos: Node.js 18 o superior.

```bash
npm install
npm run dev
```

Abre la URL que muestra Vite (por defecto `http://localhost:5173`). El servidor también escucha
en la red local, así que puedes abrir la misma dirección con la IP de tu ordenador desde el móvil.

Otros comandos:

| Comando | Qué hace |
|---|---|
| `npm test` | Pruebas automatizadas (Vitest) |
| `npm run typecheck` | Comprobación estricta de TypeScript |
| `npm run build` | Compilación de producción en `dist/` |
| `npm run preview` | Sirve `dist/` para probar la versión final |

## 2. Versión de producción

```bash
npm run build
```

Genera `dist/` con rutas **relativas** (`base: './'`): la misma carpeta funciona en la raíz de un
dominio, en una subcarpeta, dentro de un iframe o abierta desde un zip.

## 3. Subir a GitHub

```bash
git init
git add .
git commit -m "STILLPOINT prototipo"
git branch -M main
git remote add origin https://github.com/<tu-usuario>/stillpoint.git
git push -u origin main
```

`node_modules/` y `dist/` ya están en `.gitignore`.

## 4. Desplegar en Vercel

1. En [vercel.com](https://vercel.com) → **Add New… → Project** → importa el repositorio.
2. Vercel detecta la configuración de `vercel.json`:
   - Framework preset: **Vite**
   - Build command: `npm run build`
   - Output directory: `dist`
3. Si el repositorio contiene más carpetas y el juego está en `stillpoint/`, indica
   **Root Directory: `stillpoint`**.
4. **Deploy**. Cada `git push` a `main` vuelve a publicar.

Alternativa por terminal: `npm i -g vercel` y después `vercel --prod` dentro de la carpeta.

## 5. Versión estática para itch.io

```bash
npm run build
cd dist
# Windows (PowerShell):  Compress-Archive -Path * -DestinationPath ..\stillpoint-itch.zip
# macOS / Linux:         zip -r ../stillpoint-itch.zip .
```

En itch.io: **Create new project → Kind of project: HTML** → sube el zip → marca
*This file will be played in the browser*. Tamaño de viewport recomendado: **540 × 960**
(o activa *Automatically start on page load* y *Fullscreen button*). El `index.html` debe
quedar en la raíz del zip, como hace el comando anterior.

### CrazyGames, Poki y otros portales

El juego funciona en un iframe: no navega la ventana superior, se pausa al perder el foco y
guarda en `localStorage` con respaldo en memoria si el portal lo bloquea. Toda integración de
SDK está aislada en `src/platform/PlatformAdapter.ts` (`gameplayStart`, `gameplayStop`,
`happyTime`, `loadingFinished`): una versión para portal solo necesita otro adaptador.
Este prototipo no incluye anuncios, analíticas ni monetización.

---

## Diseño

### El problema que resuelve el diseño

Congelar el mundo **no permite esperar**: mientras la esfera está congelada sigue avanzando
y el reloj del mundo no corre. Lo único que la congelación permite es **llegar antes** (en
tiempo del mundo) a un mecanismo, pagando energía por cada unidad recorrida congelado. Con
4 s de energía al 15 % de velocidad, el adelanto máximo es de unos 0,6 s.

Por eso los mecanismos están diseñados para bloquear el eje solo durante **instantes
breves**, y el generador comprueba cada pieza con un validador (`src/game/PassValidator.ts`):

- Explora el plano *(posición, tiempo del mundo)*: cada paso es *libre* (+posición,
  +tiempo) o *congelado* (+posición, +0 tiempo, cuesta energía).
- Para **cada fase de llegada posible** busca, por programación dinámica, la trayectoria
  más barata (incluye combinaciones como entrar a tiempo, congelar dentro de un anillo y
  salir a tiempo).
- Solo acepta el mecanismo si **toda** fase de llegada tiene una salida dentro del
  presupuesto de energía; si no, suaviza los parámetros y vuelve a tirar. Tras varios
  fallos usa una compuerta que nunca cierra del todo.

Una prueba (`tests/simulation.test.ts`) hace jugar a un bot sencillo sobre los sistemas
reales para comprobar que los recorridos son superables.

### Mecanismos

| Tipo | Archivo | Comportamiento |
|---|---|---|
| A. Compuerta deslizante | `SlidingGate.ts` | Dos hojas sobre guías que se cierran como un obturador |
| B. Péndulo | `Pendulum.ts` | Varilla estructural; la lenteja cruza el eje en su punto más rápido. Periodo ligado a la longitud |
| C. Anillo rotatorio | `RotatingRing.ts` | Zapatas sólidas que giran en una pista; el eje cruza el anillo dos veces y el centro es seguro |
| D. Diafragma | `Iris.ts` | Láminas convexas que se expanden, se tuercen y se retraen en un parpadeo |
| E. Barras articuladas | `ScissorArm.ts` | Tijera extensible que lanza una mordaza a través del eje tras un breve amago |
| F. Compuestos | `CompoundObstacle.ts` | Parejas sincronizadas: compuertas gemelas, pinza, péndulos, anillo + compuerta, diafragma + péndulo |

*Barras articuladas* se implementa como tijera extensible (`ScissorArm.ts`) en lugar de un
brazo rotatorio: un brazo que gira alrededor de un pivote lateral recorre el eje a lo largo
y bloquea durante demasiado tiempo para ser justo con esta mecánica.

**Lenguaje visual estricto**: relleno pizarra = sólido; terracota = borde móvil o
articulación de una pieza sólida; líneas finas y discontinuas = estructura de fondo, nunca
colisiona. Cada sólido se dibuja exactamente con la geometría de su función de distancia.

### Colisiones y near-miss

Todo sólido expone una **distancia con signo** (círculo, caja, cápsula, polígono, sector
anular). Colisión es `distancia < radio`, y el mismo valor alimenta el near-miss: lo que se
ve, lo que choca y lo que puntúa siempre coinciden. Simulación a paso fijo de 120 Hz
(ninguna pieza se mueve más que una fracción de su grosor por paso). El near-miss registra
la distancia mínima durante el encuentro y se resuelve una sola vez al dejarlo atrás.

### Tiempo

```ts
worldTimeScale  = isFrozen ? CONFIG.time.worldTimeScaleFrozen  : 1;  // 0
playerTimeScale = isFrozen ? CONFIG.time.playerTimeScaleFrozen : 1;  // 0.15
```

Cada mecanismo es función pura del reloj del mundo, así que congelar el reloj los detiene a
todos a la vez y el generador puede reproducir cualquier instante.

### Balance

Todos los valores están en `src/game/GameConfig.ts`. Los principales:

| Parámetro | Valor | Nota |
|---|---|---|
| `time.maxFreezeSeconds` | 4 | Congelación máxima acumulada |
| `time.playerTimeScaleFrozen` | 0.15 | Velocidad congelada |
| `time.nearMissEnergy` | 0.2 | Energía por near-miss con el tiempo en marcha |
| `time.passiveRegenPerSecond` | 0.02 | Recuperación lenta tras 1,2 s sin congelar. **Pon 0 para la regla estricta** (energía solo por near-miss) |
| `nearMiss.threshold` | 14 | Holgura máxima en unidades del mundo |
| `generation.budgetEasy/Hard` | 1,8 / 2,6 s | Congelación que puede exigir el peor caso de un mecanismo |

La recuperación pasiva es una decisión de balance: sin ella, una partida podía quedar sin
salida si el jugador no encadenaba near-misses.

### Reto diario

La semilla es el hash de la fecha UTC `YYYY-MM-DD` con un generador mulberry32. El generador
solo consume su propio flujo (nunca la entrada ni el tiempo de fotograma), así que todos los
jugadores con la misma fecha y versión ven la misma secuencia. El récord diario se guarda en
local; no hay clasificación en línea.

### Accesibilidad

- Ratón, teclado y táctil; `pointercancel`, `lostpointercapture`, `keyup` y pérdida de foco
  liberan el control.
- Pausa manual y automática (pestaña oculta o ventana sin foco); el audio se suspende.
- Movimiento reducido (sigue `prefers-reduced-motion` y se puede cambiar): sin ondas,
  menos partículas, transiciones más cortas; la lógica no cambia.
- Indicadores que no dependen del color: la trayectoria congelada marca los choques con
  cruces, la estela congelada es punteada, el dial de energía usa marcas.
- Menús con botones HTML reales, foco visible y etiquetas accesibles.

## Estructura

```text
src/
  main.ts                 arranque, diseño, visibilidad
  game/                   reglas: tiempo, jugador, cámara, entrada, colisiones,
                          near-miss, puntuación, generador y validador
  obstacles/              los cinco mecanismos y los compuestos
  rendering/              paleta, renderizador, mecanismos, partículas, efectos
  audio/AudioEngine.ts    síntesis procedural
  ui/UIManager.ts         capa DOM accesible
  platform/               punto de integración para SDK de portales
  utils/                  matemáticas y SDF, aleatoriedad con semilla, almacenamiento
tests/                    Vitest: matemáticas, tiempo, colisiones, generación,
                          puntuación, almacenamiento y partidas simuladas
```
