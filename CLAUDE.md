# App de despachos — contexto del proyecto

Repo de la app de despachos de Nutrivibe (GitHub `nutrivibebienestarnatural-eng/despachos`). App publicada en https://despachos-lilac.vercel.app — Firebase, proyecto `fullminenet`, colecciones `pedidos` y `fotos`.

Este proyecto es independiente de `Downloads\compras\Procesadas` (donde se procesan etiquetas y fotos día a día). Acá se toca el código de la app; los datos que la app usa viven en Firestore, no en esta carpeta.

## Accesos
- `?rol=despacho` entra con sesión anónima (link para empleados), sin usuario ni contraseña.
- Con `?rol=despacho` (anónimo) se pueden subir fotos a pedidos existentes, pero NO crear pedidos nuevos (Firestore lo deniega). Para crear pedidos hay que iniciar sesión en el navegador y usar `crearPedido({...})`.
- La app no guarda si una etiqueta fue impresa.

## Subir una foto a un pedido (workflow manual)
1. Copiar `index.html` junto a las fotos a subir.
2. Servir esa carpeta en `localhost:8765` (el navegador bloquea el fetch a localhost desde el dominio de Vercel si no se sirve así).
3. Abrir `http://localhost:8765/_app.html?rol=despacho`.
4. Ejecutar `guardarFotoPedido(id, await comprimirFoto(file))`. El `id` del pedido se busca por el número de venta en los documentos de `pedidos`.
5. Al terminar, borrar la copia de `index.html` y detener el servidor.

## Cuidado al crear pedidos
Verificar siempre los `prods` antes de confirmar: `prodsDesdeTexto` confunde D3+K2 → Vitamina A, Malato → Multi Magnesio, y no reconoce NAC.

Ver también memoria `app-despachos` y `flujo-control-fotos` (control de fotos contra la orden, en la otra carpeta).
