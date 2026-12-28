# Cómo está armado el sistema

App de despacho de Fullminet. Es una web común (HTML + JavaScript), sin frameworks ni compilación:
se sube a GitHub y Vercel la publica sola en https://despachos-lilac.vercel.app

## Los archivos

```
index.html          La pantalla: estilos, textos fijos y la lista de archivos JS que carga
js/                 El programa, partido por tema (se cargan EN ORDEN, de arriba a abajo)
api/                Lo que corre en el servidor de Vercel (claves secretas, nunca en el navegador)
```

### js/ — qué hay en cada archivo

| Archivo | Qué contiene |
|---|---|
| `01-config.js` | Config de Firebase, empresas, catálogo de productos, zonas, precios, packs, códigos de barras |
| `02-estados.js` | Los estados por los que pasa un pedido, la sugerencia de ruta y el registro de errores |
| `03-datos.js` | La única puerta a la base: `DB.create / update / delete / get / subscribe` |
| `04-utiles.js` | Variables en memoria (`PEDIDOS`, `ROL`, …) y ayudas generales |
| `05-fotos.js` | Fotos de pedidos y lectura del QR de la etiqueta |
| `06-despacho.js` | Tablero **Control**, avisos a Telegram y la solapa **Despacho** |
| `07-stock.js` | Stock: niveles, movimientos, mínimos y cuánto sacó cada empresa |
| `08-caja.js` | Cuenta corriente, caja, cobros y cierres de período |
| `09-operacion.js` | Pantallas del día: zonas, cuenta, salidas, cobro, checkout, entregas |
| `09b-navegacion.js` | **El menú del admin**: las 4 secciones, la barra de arriba y a qué pantalla va cada botón. Si agregás una pantalla, se declara acá |
| `10-ui.js` | Piezas de interfaz, el `render()` principal y a qué pantalla va cada rol |
| `11-vistas.js` | Vistas del admin: Hoy, Pedidos, Listados, exportaciones, kanban |
| `12-importar.js` | Importar pedidos: Tienda Nube, Mercado Libre, CSV y PDF |
| `13-catalogo.js` | Catálogo, cupones, mínimos y lectura de etiquetas de ML |
| `13b-equivalencias.js` | Pantalla **Equivalencias** (Más): la lista de qué producto es cada SKU / nombre de venta; corregir o quitar vínculos |
| `14-etiquetas.js` | Carga de stock e impresión de etiquetas (incluida la térmica 10×15) |
| `14d-agenda.js` | **Agenda**: pedidos con fecha de despacho (`despacharEl`), búsqueda de la etiqueta el día y control de que coincida con el pedido (avisa por cartel y Telegram) |
| `14b-conteo.js` | **Conteo de estanterías** con la cámara del celular (link `?rol=conteo`): escanear, contar y guardar en Stock 1 o Stock 2 |
| `15-arranque.js` | La simulación de demostración y el arranque de la app |

Todos los archivos comparten el mismo ámbito: una función de `11-vistas.js` puede llamar a una de
`07-stock.js` sin importar nada. Por eso **el orden de carga en `index.html` importa**: si movés un
archivo de lugar, puede romperse.

### api/ — lo que corre en Vercel

| Archivo | Para qué |
|---|---|
| `tiendanube.js` | Trae pedidos de Tienda Nube y le avisa cuando se despachan |
| `tn-auth.js` | Conexión (OAuth) con Tienda Nube |
| `mercadolibre.js`, `ml-auth.js`, `ml-connect.js`, `ml-webhook.js` | Lo mismo para Mercado Libre |
| `avisar-nuevos.js` | Aviso por Telegram de pedidos nuevos de Mercado Libre (Nutrivibe, Suplemundo, Nutrashop). Lo dispara un servicio externo cada pocos minutos con `?key=AVISOS_KEY`; solo avisa, no importa nada |
| `telegram.js` | Manda fotos, textos y PDF al bot de Telegram |
| `telegram-webhook.js`, `telegram-sync.js`, `telegram-fotos.js`, `telegram-correcciones.js` | Respuestas y sincronización con el bot |

Las claves (tokens) **no van en el código**: se cargan en Vercel → Settings → Environment Variables.

## Dónde se guardan los datos (Firebase)

| Colección | Qué guarda |
|---|---|
| `pedidos` | Los pedidos y, además, documentos especiales marcados con `tipo`: `stock`, `packs`, `caja`, `cierres`, `barcodes`, `prodsExtra`, `ignorados` |
| `movs` | Los movimientos de stock, uno por documento (antes iban todos adentro de `stock` y eso lo hacía crecer sin límite) |
| `fotos` | Las fotos grandes de los pedidos (en el pedido queda solo una miniatura) |
| `usuarios` | Qué rol tiene cada cuenta que inicia sesión |

**Reglas que tienen que estar en Firestore** (si falta alguna, esa parte deja de guardar):

```
match /pedidos/{doc}  { allow read, write: if request.auth != null; }
match /movs/{doc}     { allow read, write: if request.auth != null; }
match /fotos/{doc}    { allow read, write: if request.auth != null; }
match /usuarios/{doc} { allow read:        if request.auth != null; }
```

La empleada entra por link (`?rol=despacho`) sin usuario propio: la app la hace entrar como
**anónima**, así que en Firebase → Authentication tiene que estar habilitado el acceso anónimo.

## El menú del admin

Todo el menú sale de una sola lista, `SECCIONES`, en `js/09b-navegacion.js`:

| Sección | Pantallas |
|---|---|
| 🎯 Hoy | Tablero (inicio), Resumen del día, Preparar, Despacho, Checkout |
| 📦 Pedidos | Todos, Entregas, Hoja de ruta, Zonas, Repickeo, Etiquetas |
| 🗃️ Stock | Stock, 📷 Conteo, Lo que salió, Mínimos, Cargar remito, Depósito |
| 💰 Plata | Cuenta, Facturar, Corte de caja, Cierre |
| ⋯ Más | Listados, Consolidado, Exportar, Informes, Equivalencias, Cupones, Panel viejo |

Para saltar a cualquier pantalla desde un botón: `onclick="irA('salidas')"`.

## Los roles

| Rol | Cómo entra | Qué ve |
|---|---|---|
| Admin | usuario y contraseña | todo |
| Operador / despacho | link `?rol=operador` o `?rol=despacho` | solo preparar y despachar |
| Conteo | link `?rol=conteo` | solo la pantalla de conteo de estanterías |

## Los dos stocks (depósitos)

Hay dos stocks físicos: **Stock 1** (`principal`, el de siempre) y **Stock 2** (`stock2`). Los movimientos de los dos
van a la colección `movs`; los del Stock 2 llevan `deposito:"stock2"` y los viejos no tienen ese campo (= Stock 1).
`stockState()` sin argumento devuelve **solo el Stock 1**, así ninguna pantalla vieja mezcla los dos;
`stockState("stock2")` da el otro. Los nombres visibles se cambian desde Conteo → ✏️ Renombrar.

El **conteo** reemplaza: lo que se cuenta pasa a ser el stock de ese depósito. Se guarda un movimiento
`tipo:"conteo"` con la diferencia con signo (`cant`), lo contado (`contado`), lo que había (`antes`) y quién contó.
No cuenta como salida, así que no aparece en "Lo que salió" ni en el cierre.
| Cadete | link `?rol=cadete` | sus entregas del día |
| Cliente | link de seguimiento `?p=...` | el estado de su pedido |

## Para hacer un cambio

1. Buscá el archivo por el tema en la tabla de arriba.
2. Editá y guardá.
3. `git add -A && git commit -m "qué cambiaste" && git push`
4. Vercel publica solo en uno o dos minutos. En la app, recargar con Ctrl+F5.

Si algo falla, la app ahora **registra el error** y los graves los manda al bot de Telegram.
